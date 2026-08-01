import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { resolveForDate, datesOfMonth, datesOfWeek, dateKey } from "@/lib/shiftCoverage";
import { derivePeriodDates, type WeeklyPatternMap, type OverrideMap } from "@/lib/payrollCalc";
import type { Weekday, ShiftStatus, ShiftLength } from "@prisma/client";

const periodTypeSchema = z.enum(["BRANCH_PERIOD_1", "BRANCH_PERIOD_2", "PART_TIME_WEEKLY"]);

/** Per-branch, per-period roster: which employees actually resolve to WORKING at this
 * branch on which dates — lets a Manager cross-check the recorded schedule against
 * reality before confirming, instead of confirming blind. */
export async function GET(req: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const branchId = req.nextUrl.searchParams.get("branchId");
  if (!branchId) return NextResponse.json({ error: "กรุณาระบุสาขา" }, { status: 400 });

  const periodTypeParsed = periodTypeSchema.safeParse(req.nextUrl.searchParams.get("periodType"));
  if (!periodTypeParsed.success) return NextResponse.json({ error: "periodType ไม่ถูกต้อง" }, { status: 400 });
  const periodType = periodTypeParsed.data;
  const month = req.nextUrl.searchParams.get("month") ?? undefined;
  const weekStart = req.nextUrl.searchParams.get("weekStart") ?? undefined;

  const branch = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!branch) return NextResponse.json({ error: "ไม่พบสาขา" }, { status: 404 });

  let periodStart: Date, periodEnd: Date;
  try {
    ({ periodStart, periodEnd } = derivePeriodDates(periodType, { month, weekStart }));
  } catch {
    return NextResponse.json({ error: "กรุณาระบุ month หรือ weekStart ให้ตรงกับ periodType" }, { status: 400 });
  }

  const rangeDates = periodType === "PART_TIME_WEEKLY" ? datesOfWeek(dateKey(periodStart)) : datesOfMonth(month!).filter((d) => d >= periodStart && d <= periodEnd);

  const [employees, assignments, overrides] = await Promise.all([
    prisma.employee.findMany({
      where: { isActive: true },
      select: { id: true, name: true, employeeType: true },
      orderBy: { name: "asc" },
    }),
    prisma.weeklyShiftAssignment.findMany(),
    prisma.dailyShiftOverride.findMany({ where: { date: { gte: rangeDates[0], lte: rangeDates[rangeDates.length - 1] } } }),
  ]);

  const weeklyByStaff: WeeklyPatternMap = new Map();
  for (const a of assignments) {
    const m = weeklyByStaff.get(a.employeeId) ?? {};
    m[a.day as Weekday] = { status: a.status as ShiftStatus, branchId: a.branchId, shiftLength: a.shiftLength as ShiftLength };
    weeklyByStaff.set(a.employeeId, m);
  }
  const overrideByKey: OverrideMap = new Map(overrides.map((o) => [`${o.employeeId}:${dateKey(o.date)}`, { status: o.status, branchId: o.branchId, shiftLength: o.shiftLength }]));

  const rosterByEmployee = new Map<string, { id: string; name: string; employeeType: string; dates: { date: string; shiftLength: string }[] }>();
  for (const emp of employees) {
    const weekly = weeklyByStaff.get(emp.id) ?? {};
    for (const d of rangeDates) {
      const override = overrideByKey.get(`${emp.id}:${dateKey(d)}`) ?? null;
      const resolved = resolveForDate(d, weekly, override);
      if (resolved.status === "WORKING" && resolved.branchId === branchId) {
        const entry = rosterByEmployee.get(emp.id) ?? { id: emp.id, name: emp.name, employeeType: emp.employeeType, dates: [] };
        entry.dates.push({ date: dateKey(d), shiftLength: resolved.shiftLength });
        rosterByEmployee.set(emp.id, entry);
      }
    }
  }

  const roster = Array.from(rosterByEmployee.values()).sort((a, b) => b.dates.length - a.dates.length);

  return NextResponse.json({
    branchId,
    branchName: branch.name,
    periodStart: dateKey(periodStart),
    periodEnd: dateKey(periodEnd),
    roster,
  });
}
