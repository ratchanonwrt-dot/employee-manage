import type { EmployeeType, ShiftLength, ShiftStatus, Weekday } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { resolveForDate } from "@/lib/shiftCoverage";
import {
  attendanceState,
  shiftHasEnded,
  shiftWindowMinutes,
  summarizeDay,
  type AttendanceState,
} from "@/lib/attendance";
import { isBranchOpenOn } from "@/lib/branchClosure";

/** HR's read model for one day of branch attendance: the roster for that date
 * joined to the punches that actually happened.
 *
 * Written as four whole-table reads plus one indexed punch read, rather than
 * per-branch queries in a loop — the roster resolution needs every employee's
 * weekly pattern anyway (an employee can be scheduled at any branch), so
 * fanning out per branch would re-read the same rows twenty times. */

export interface AttendancePunchView {
  id: string;
  direction: "IN" | "OUT";
  at: Date;
  /** Whether a photo exists — deliberately not the URL. The store is private and
   * the image is fetched through /api/attendance/selfie/[id], so a blob URL has
   * no business travelling to the browser. */
  hasSelfie: boolean;
  lateMinutes: number | null;
  earlyOutMinutes: number | null;
  source: "BRANCH_SELFIE" | "FINGERPRINT" | "MANUAL";
  note: string | null;
}

export interface AttendanceRow {
  employeeId: string;
  name: string;
  employeeType: EmployeeType;
  scheduled: boolean;
  shiftLength: ShiftLength;
  state: AttendanceState;
  firstInAt: Date | null;
  lastOutAt: Date | null;
  lateMinutes: number | null;
  punches: AttendancePunchView[];
}

export interface AttendanceBranchGroup {
  branchId: string;
  code: string;
  name: string;
  openTime: string;
  closeTime: string;
  rows: AttendanceRow[];
}

export interface AttendanceDay {
  date: string;
  branches: AttendanceBranchGroup[];
  totals: Record<AttendanceState, number>;
}

export async function loadAttendanceDay(
  date: Date,
  filterBranchId?: string | null,
  now: Date = new Date()
): Promise<AttendanceDay> {
  const [branches, employees, assignments, overrides, punches] = await Promise.all([
    prisma.branch.findMany({
      where: { isActive: true, ...(filterBranchId ? { id: filterBranchId } : {}) },
      orderBy: { code: "asc" },
    }),
    prisma.employee.findMany({
      where: { isActive: true },
      select: { id: true, name: true, employeeType: true, hireDate: true, resignDate: true },
      orderBy: { name: "asc" },
    }),
    prisma.weeklyShiftAssignment.findMany(),
    prisma.dailyShiftOverride.findMany({ where: { date } }),
    prisma.branchCheckIn.findMany({
      where: { workDate: date, ...(filterBranchId ? { branchId: filterBranchId } : {}) },
      orderBy: { at: "asc" },
    }),
  ]);

  const overrideByEmployee = new Map(overrides.map((o) => [o.employeeId, o]));
  const weeklyByEmployee = new Map<
    string,
    Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null; shiftLength: ShiftLength }>>
  >();
  for (const a of assignments) {
    const m = weeklyByEmployee.get(a.employeeId) ?? {};
    m[a.day] = { status: a.status, branchId: a.branchId, shiftLength: a.shiftLength };
    weeklyByEmployee.set(a.employeeId, m);
  }

  const employeeById = new Map(employees.map((e) => [e.id, e]));

  // employeeId -> punches, and employeeId -> the branch they actually punched at
  // (which is the branch they get listed under, scheduled there or not).
  const punchesByEmployee = new Map<string, typeof punches>();
  const punchedBranchByEmployee = new Map<string, string>();
  for (const p of punches) {
    const list = punchesByEmployee.get(p.employeeId) ?? [];
    list.push(p);
    punchesByEmployee.set(p.employeeId, list);
    if (!punchedBranchByEmployee.has(p.employeeId)) punchedBranchByEmployee.set(p.employeeId, p.branchId);
  }

  const totals: Record<AttendanceState, number> = {
    PRESENT: 0,
    LATE: 0,
    ABSENT: 0,
    MISSING_OUT: 0,
    EXEMPT: 0,
    OFF: 0,
  };

  const rowsByBranch = new Map<string, AttendanceRow[]>();
  const pushRow = (branchId: string, row: AttendanceRow) => {
    const list = rowsByBranch.get(branchId) ?? [];
    list.push(row);
    rowsByBranch.set(branchId, list);
  };

  const branchById = new Map(branches.map((b) => [b.id, b]));

  const buildRow = (
    employee: { id: string; name: string; employeeType: EmployeeType },
    branchId: string,
    scheduled: boolean,
    shiftLength: ShiftLength
  ): AttendanceRow => {
    const branch = branchById.get(branchId)!;
    const own = punchesByEmployee.get(employee.id) ?? [];
    const day = summarizeDay(own);
    const { end } = shiftWindowMinutes(branch, shiftLength);
    const state = attendanceState(scheduled, day, shiftHasEnded(date, end, now), branch.checkInEnabled);
    totals[state] += 1;

    return {
      employeeId: employee.id,
      name: employee.name,
      employeeType: employee.employeeType,
      scheduled,
      shiftLength,
      state,
      firstInAt: day.firstIn?.at ?? null,
      lastOutAt: day.lastOut?.at ?? null,
      lateMinutes: day.firstIn?.lateMinutes ?? null,
      punches: own.map((p) => ({
        id: p.id,
        direction: p.direction,
        at: p.at,
        hasSelfie: Boolean(p.selfieUrl),
        lateMinutes: p.lateMinutes,
        earlyOutMinutes: p.earlyOutMinutes,
        source: p.source,
        note: p.note,
      })),
    };
  };

  const handled = new Set<string>();

  for (const e of employees) {
    if (e.hireDate && date < e.hireDate) continue;
    if (e.resignDate && date > e.resignDate) continue;

    const resolved = resolveForDate(date, weeklyByEmployee.get(e.id) ?? {}, overrideByEmployee.get(e.id) ?? null);
    if (resolved.status !== "WORKING" || !resolved.branchId) continue;
    if (!branchById.has(resolved.branchId)) continue; // filtered out, or an inactive branch
    if (!isBranchOpenOn(branchById.get(resolved.branchId)!, date)) continue; // not open yet that day

    pushRow(resolved.branchId, buildRow(e, resolved.branchId, true, resolved.shiftLength));
    handled.add(e.id);
  }

  // Anyone who punched somewhere they weren't scheduled — the case the tablet's
  // "ไม่พบชื่อ" list produces. They'd be invisible otherwise, which is the
  // opposite of what HR needs from this page.
  for (const [employeeId, branchId] of punchedBranchByEmployee) {
    if (handled.has(employeeId)) continue;
    const employee = employeeById.get(employeeId);
    if (!employee || !branchById.has(branchId)) continue;
    pushRow(branchId, buildRow(employee, branchId, false, "FULL_DAY"));
  }

  return {
    date: date.toISOString().slice(0, 10),
    branches: branches.map((b) => ({
      branchId: b.id,
      code: b.code,
      name: b.name,
      openTime: b.openTime,
      closeTime: b.closeTime,
      rows: (rowsByBranch.get(b.id) ?? []).sort((a, z) => a.name.localeCompare(z.name, "th")),
    })),
    totals,
  };
}

export interface AttendanceFinding {
  employeeId: string;
  name: string;
  /** "YYYY-MM-DD" */
  date: string;
  branchId: string;
  branchName: string;
  kind: "ABSENT" | "LATE";
  lateMinutes: number | null;
  /** True when a LATE/ABSENCE adjustment already exists for this person on this
   * day — the page greys those out so running the review twice before closing a
   * period can't double-deduct anyone. */
  alreadyAdjusted: boolean;
}

/** Everything in a pay period that costs someone money: scheduled days with no
 * check-in at all, and check-ins past the grace period.
 *
 * This deliberately produces a LIST TO REVIEW, not deductions. The adjustment
 * ledger in this app is manager-typed by design (a person decides the baht for
 * each entry), and attendance data is exactly the kind of evidence that has
 * good explanations behind it — a phone with no signal, a device left at home.
 * Automating the deduction would launder a guess into a payroll line.
 *
 * Dates from today onward are excluded: a shift still in progress has not been
 * missed yet. */
export async function loadAttendanceFindings(start: Date, end: Date, now: Date = new Date()) {
  const today = new Date(
    `${new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)}T00:00:00.000Z`
  );
  const effectiveEnd = end < today ? end : new Date(today.getTime() - 86_400_000);
  if (effectiveEnd < start) return [] as AttendanceFinding[];

  const [branches, employees, assignments, overrides, punches, adjustments] = await Promise.all([
    prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    prisma.employee.findMany({
      where: { isActive: true },
      select: { id: true, name: true, hireDate: true, resignDate: true },
      orderBy: { name: "asc" },
    }),
    prisma.weeklyShiftAssignment.findMany(),
    prisma.dailyShiftOverride.findMany({ where: { date: { gte: start, lte: effectiveEnd } } }),
    prisma.branchCheckIn.findMany({
      where: { workDate: { gte: start, lte: effectiveEnd } },
      select: { employeeId: true, workDate: true, direction: true, at: true, lateMinutes: true },
    }),
    prisma.branchPayrollAdjustment.findMany({
      where: { date: { gte: start, lte: effectiveEnd }, type: { in: ["ABSENCE", "LATE"] } },
      select: { employeeId: true, date: true, type: true },
    }),
  ]);

  const branchById = new Map(branches.map((b) => [b.id, b]));
  const overrideByKey = new Map(overrides.map((o) => [`${o.employeeId}|${dateKey(o.date)}`, o]));
  const adjustedKeys = new Set(adjustments.map((a) => `${a.employeeId}|${dateKey(a.date)}`));

  const weeklyByEmployee = new Map<
    string,
    Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null; shiftLength: ShiftLength }>>
  >();
  for (const a of assignments) {
    const m = weeklyByEmployee.get(a.employeeId) ?? {};
    m[a.day] = { status: a.status, branchId: a.branchId, shiftLength: a.shiftLength };
    weeklyByEmployee.set(a.employeeId, m);
  }

  const punchesByKey = new Map<string, typeof punches>();
  for (const p of punches) {
    const key = `${p.employeeId}|${dateKey(p.workDate)}`;
    const list = punchesByKey.get(key) ?? [];
    list.push(p);
    punchesByKey.set(key, list);
  }

  const findings: AttendanceFinding[] = [];

  for (let d = new Date(start); d <= effectiveEnd; d = new Date(d.getTime() + 86_400_000)) {
    const key = dateKey(d);
    for (const e of employees) {
      if (e.hireDate && d < e.hireDate) continue;
      if (e.resignDate && d > e.resignDate) continue;

      const resolved = resolveForDate(d, weeklyByEmployee.get(e.id) ?? {}, overrideByKey.get(`${e.id}|${key}`) ?? null);
      if (resolved.status !== "WORKING" || !resolved.branchId) continue;
      const branch = branchById.get(resolved.branchId);
      if (!branch) continue;
      if (!isBranchOpenOn(branch, d)) continue; // a shop that hadn't opened can't be missed
      // No check-in at this branch means no evidence either way — never turn
      // that into a ขาด/สาย line someone might deduct for.
      if (!branch.checkInEnabled) continue;

      const day = summarizeDay(punchesByKey.get(`${e.id}|${key}`) ?? []);
      const base = {
        employeeId: e.id,
        name: e.name,
        date: key,
        branchId: branch.id,
        branchName: branch.name,
        alreadyAdjusted: adjustedKeys.has(`${e.id}|${key}`),
      };

      if (!day.firstIn) {
        findings.push({ ...base, kind: "ABSENT", lateMinutes: null });
      } else if ((day.firstIn.lateMinutes ?? 0) > 0) {
        findings.push({ ...base, kind: "LATE", lateMinutes: day.firstIn.lateMinutes });
      }
    }
  }

  return findings;
}

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}
