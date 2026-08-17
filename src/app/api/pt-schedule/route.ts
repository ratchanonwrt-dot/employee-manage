import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { resolveForDate, dateKey, datesOfWeek } from "@/lib/shiftCoverage";
import { computePtWeeklyPayrollRows, type WeeklyPatternMap, type OverrideMap } from "@/lib/payrollCalc";
import type { Weekday, ShiftStatus, ShiftLength } from "@prisma/client";

function parseDate(dateStr: string | null) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  return new Date(`${dateStr}T00:00:00.000Z`);
}

/** Monday (UTC-midnight) of the week containing `date`. */
function mondayOf(date: Date): Date {
  const jsDay = date.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = jsDay === 0 ? 6 : jsDay - 1;
  return new Date(date.getTime() - diffToMonday * 86400000);
}

export async function GET(req: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const date = parseDate(req.nextUrl.searchParams.get("date"));
  if (!date) return NextResponse.json({ error: "วันที่ไม่ถูกต้อง" }, { status: 400 });

  const weekDates = datesOfWeek(dateKey(mondayOf(date)));
  const first = weekDates[0];
  const last = weekDates[6];

  const [ptEmployees, branches] = await Promise.all([
    prisma.employee.findMany({
      where: { isActive: true, employeeType: "PART_TIME" },
      select: { id: true, name: true, branchId: true, salary: true, allowedBranches: { select: { branchId: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
  ]);

  const ptIds = ptEmployees.map((e) => e.id);
  const [weeklyAssignments, overrides] = await Promise.all([
    prisma.weeklyShiftAssignment.findMany({ where: { employeeId: { in: ptIds } } }),
    prisma.dailyShiftOverride.findMany({ where: { employeeId: { in: ptIds }, date: { gte: first, lte: last } } }),
  ]);

  const weeklyByStaff = new Map<string, Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null; shiftLength: ShiftLength }>>>();
  for (const a of weeklyAssignments) {
    const m = weeklyByStaff.get(a.employeeId) ?? {};
    m[a.day] = { status: a.status, branchId: a.branchId, shiftLength: a.shiftLength };
    weeklyByStaff.set(a.employeeId, m);
  }
  const overrideByKey = new Map(overrides.map((o) => [`${o.employeeId}:${dateKey(o.date)}`, o]));
  const branchName = new Map(branches.map((b) => [b.id, b.name]));

  // Same weekly PT payroll math as /api/payroll/pt-weekly, so the totals shown
  // here can never drift out of sync with what actually gets paid.
  const overrideByKeyForPay: OverrideMap = new Map(
    overrides.map((o) => [
      `${o.employeeId}:${dateKey(o.date)}`,
      { status: o.status, branchId: o.branchId, shiftLength: o.shiftLength, specialRateAmount: o.specialRateAmount != null ? Number(o.specialRateAmount) : null },
    ])
  );
  const payRows = computePtWeeklyPayrollRows({
    weekDates,
    staffList: ptEmployees.map((e) => ({ id: e.id, name: e.name, employeeType: "PART_TIME", salary: e.salary != null ? Number(e.salary) : 0, roomId: null })),
    weeklyByStaff: weeklyByStaff as WeeklyPatternMap,
    overrideByKey: overrideByKeyForPay,
  });
  const payByEmployee = new Map(payRows.map((r) => [r.id, r]));

  const result = ptEmployees.map((e) => {
    const weekly = weeklyByStaff.get(e.id) ?? {};
    const week = weekDates.map((d) => {
      const override = overrideByKey.get(`${e.id}:${dateKey(d)}`) ?? null;
      const r = resolveForDate(d, weekly, override);
      return {
        date: dateKey(d),
        status: r.status,
        branchId: r.branchId,
        branchName: r.branchId ? (branchName.get(r.branchId) ?? null) : null,
        shiftLength: r.shiftLength,
        specialRateAmount: override?.specialRateAmount != null ? Number(override.specialRateAmount) : null,
        specialRateHours: override?.specialRateHours != null ? Number(override.specialRateHours) : null,
      };
    });
    const todayCell = week.find((c) => c.date === dateKey(date))!;
    const pay = payByEmployee.get(e.id);

    return {
      id: e.id,
      name: e.name,
      branchId: e.branchId,
      allowedBranchIds: e.allowedBranches.map((a) => a.branchId),
      today: todayCell,
      week,
      weekWorkDays: pay?.rangeWorkDays ?? 0,
      weekPay: pay?.totalPay ?? 0,
    };
  });

  return NextResponse.json({
    date: dateKey(date),
    weekDates: weekDates.map(dateKey),
    branches: branches.map((b) => ({ id: b.id, code: b.code, name: b.name })),
    staff: result,
  });
}
