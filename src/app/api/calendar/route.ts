import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { getWeekday, requiredFor, resolveForDate, datesOfMonth, dateKey } from "@/lib/shiftCoverage";
import type { Weekday, ShiftStatus, ShiftLength } from "@prisma/client";
import { isBranchOpenOn } from "@/lib/branchClosure";

export async function GET(req: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const month = req.nextUrl.searchParams.get("month");
  if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return NextResponse.json({ error: "เดือนไม่ถูกต้อง (YYYY-MM)" }, { status: 400 });
  }

  const dates = datesOfMonth(month);
  const first = dates[0];
  const last = dates[dates.length - 1];

  const [staffList, branches, assignments, overrides] = await Promise.all([
    prisma.employee.findMany({
      where: { isActive: true },
      select: { id: true, name: true, employeeType: true, minDaysOffPerMonth: true },
      orderBy: [{ employeeType: "asc" }, { name: "asc" }],
    }),
    prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    prisma.weeklyShiftAssignment.findMany(),
    prisma.dailyShiftOverride.findMany({ where: { date: { gte: first, lte: last } } }),
  ]);

  const weeklyByStaff = new Map<string, Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null; shiftLength: ShiftLength }>>>();
  for (const a of assignments) {
    const m = weeklyByStaff.get(a.employeeId) ?? {};
    m[a.day] = { status: a.status, branchId: a.branchId, shiftLength: a.shiftLength };
    weeklyByStaff.set(a.employeeId, m);
  }
  const overrideByKey = new Map(overrides.map((o) => [`${o.employeeId}:${dateKey(o.date)}`, o]));

  const branchById = new Map(branches.map((b) => [b.id, b]));

  // Per-staff rows: resolved cell for every date + monthly aggregates
  const rows = staffList.map((s) => {
    const weekly = weeklyByStaff.get(s.id) ?? {};
    let workDays = 0;
    let offDays = 0;
    let transportTotal = 0;
    const cells = dates.map((d) => {
      const override = overrideByKey.get(`${s.id}:${dateKey(d)}`) ?? null;
      const r = resolveForDate(d, weekly, override);
      if (r.status === "WORKING") {
        workDays++;
        const branch = r.branchId ? branchById.get(r.branchId) : null;
        // Transport is paid only for dorm/rotating staff (type 1) — FIXED live near their
        // branch and PT are paid per shift. Round-trip = destination branch's one-way rate ×2.
        if (s.employeeType === "ROTATING" && branch?.transportPerTrip != null) {
          transportTotal += Number(branch.transportPerTrip) * 2;
        }
      } else if (r.status === "OFF") {
        offDays++;
      }
      return {
        date: dateKey(d),
        status: r.status,
        branchName: r.branchId ? (branchById.get(r.branchId)?.name ?? null) : null,
        shiftLength: r.shiftLength,
        fromOverride: r.fromOverride,
      };
    });
    return {
      id: s.id,
      name: s.name,
      employeeType: s.employeeType,
      cells,
      workDays,
      offDays,
      transportTotal,
      minDaysOff: s.minDaysOffPerMonth,
      offDeficit: Math.max(0, s.minDaysOffPerMonth - offDays), // >0 = below labor-law floor
    };
  });

  // Per-date coverage summary: how many branches are short, and which
  const daySummaries = dates.map((d) => {
    const wd = getWeekday(d);
    const counts = new Map<string, number>();
    for (const s of staffList) {
      const override = overrideByKey.get(`${s.id}:${dateKey(d)}`) ?? null;
      const r = resolveForDate(d, weeklyByStaff.get(s.id) ?? {}, override);
      if (r.status === "WORKING" && r.branchId) {
        counts.set(r.branchId, (counts.get(r.branchId) ?? 0) + 1);
      }
    }
    const shortBranches: string[] = [];
    for (const b of branches) {
      if (!isBranchOpenOn(b, d)) continue; // not open yet / already closed that day
      const required = requiredFor(b, wd);
      const actual = counts.get(b.id) ?? 0;
      if (actual < required) shortBranches.push(`${b.name} (-${required - actual})`);
    }
    return { date: dateKey(d), weekday: wd, shortCount: shortBranches.length, shortBranches };
  });

  return NextResponse.json({
    month,
    dates: dates.map(dateKey),
    rows,
    daySummaries,
    totalShortCells: daySummaries.reduce((sum, d) => sum + d.shortCount, 0),
  });
}
