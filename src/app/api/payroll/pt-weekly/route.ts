import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfWeek, getWeekday, dateKey } from "@/lib/shiftCoverage";
import { computePtWeeklyPayrollRows, fieldValueAsOfRangeEnd, hideResignedZeroPay, type WeeklyPatternMap, type OverrideMap } from "@/lib/payrollCalc";
import { loadPostRangeChangeLogs } from "@/lib/salaryAsOf";
import { loadPtSocialSecurityAlreadyThisMonth } from "@/lib/ptSocialSecurity";
import type { Weekday, ShiftStatus, ShiftLength } from "@prisma/client";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  const staff = await requirePermission("report.payroll.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const weekStartStr = req.nextUrl.searchParams.get("weekStart") ?? "";
  if (!DATE_RE.test(weekStartStr)) return NextResponse.json({ error: "กรุณาระบุวันที่เริ่มสัปดาห์ (YYYY-MM-DD)" }, { status: 400 });
  const weekStart = new Date(`${weekStartStr}T00:00:00.000Z`);
  if (getWeekday(weekStart) !== "MON") return NextResponse.json({ error: "วันที่เริ่มสัปดาห์ต้องเป็นวันจันทร์" }, { status: 400 });

  const periodType = "PART_TIME_WEEKLY" as const;

  const existingRun = await prisma.payrollRun.findUnique({
    where: { periodType_periodStart: { periodType, periodStart: weekStart } },
    include: { lines: { include: { employee: { select: { resignDate: true } } } }, closedByUser: { select: { name: true } } },
  });
  const weekDates = datesOfWeek(weekStartStr);
  const weekEndStr = dateKey(weekDates[6]);

  if (existingRun) {
    const closedRows = existingRun.lines.map((l) => ({
      id: l.employeeId,
      name: l.employeeName,
      salary: Number(l.salary),
      rangeWorkDays: l.rangeWorkDays,
      halfDays: l.halfDays,
      basePay: Number(l.basePay),
      socialSecurityDeduction: Number(l.socialSecurityDeduction),
      withholdingTax: Number(l.withholdingTax),
      totalPay: Number(l.totalPay),
    }));
    const resignDateById = new Map(existingRun.lines.map((l) => [l.employeeId, l.employee.resignDate]));
    return NextResponse.json({
      weekStart: weekStartStr,
      weekEnd: weekEndStr,
      closed: true,
      payrollRunId: existingRun.id,
      closedAt: existingRun.closedAt,
      closedByName: existingRun.closedByUser.name,
      rows: hideResignedZeroPay(closedRows, resignDateById),
    });
  }

  const [staffList, assignments, overrides] = await Promise.all([
    prisma.employee.findMany({
      where: { isActive: true, employeeType: "PART_TIME" },
      select: {
        id: true,
        name: true,
        employeeType: true,
        salary: true,
        roomId: true,
        hireDate: true,
        resignDate: true,
        socialSecurityEnabled: true,
        socialSecurityAmountPeriod1: true,
        socialSecurityAmountPeriod2: true,
        withholdingTaxEnabled: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.weeklyShiftAssignment.findMany(),
    prisma.dailyShiftOverride.findMany({ where: { date: { gte: weekDates[0], lte: weekDates[6] } } }),
  ]);

  const weeklyByStaff: WeeklyPatternMap = new Map();
  for (const a of assignments) {
    const m = weeklyByStaff.get(a.employeeId) ?? {};
    m[a.day as Weekday] = { status: a.status as ShiftStatus, branchId: a.branchId, shiftLength: a.shiftLength as ShiftLength };
    weeklyByStaff.set(a.employeeId, m);
  }
  const overrideByKey: OverrideMap = new Map(
    overrides.map((o) => [
      `${o.employeeId}:${dateKey(o.date)}`,
      { status: o.status, branchId: o.branchId, shiftLength: o.shiftLength, specialRateAmount: o.specialRateAmount != null ? Number(o.specialRateAmount) : null },
    ])
  );
  // A rate raise typed after the week already ended must not bounce its pay.
  const postRangeLogs = await loadPostRangeChangeLogs("branch", weekDates[6]);
  const salaryAsOf = fieldValueAsOfRangeEnd(postRangeLogs, weekDates[6], "salary");
  const staffInputs = staffList.map((s) => ({
    id: s.id,
    name: s.name,
    employeeType: s.employeeType,
    salary: salaryAsOf.has(s.id) ? (salaryAsOf.get(s.id) ?? 0) : s.salary != null ? Number(s.salary) : 0,
    roomId: s.roomId,
    hireDate: s.hireDate,
    resignDate: s.resignDate,
    socialSecurityEnabled: s.socialSecurityEnabled,
    socialSecurityAmountPeriod1: s.socialSecurityAmountPeriod1 != null ? Number(s.socialSecurityAmountPeriod1) : null,
    socialSecurityAmountPeriod2: s.socialSecurityAmountPeriod2 != null ? Number(s.socialSecurityAmountPeriod2) : null,
    withholdingTaxEnabled: s.withholdingTaxEnabled,
  }));

  const socialSecurityAlreadyThisMonthById = await loadPtSocialSecurityAlreadyThisMonth(weekDates);
  const rows = computePtWeeklyPayrollRows({ weekDates, staffList: staffInputs, weeklyByStaff, overrideByKey, socialSecurityAlreadyThisMonthById });
  const resignDateById = new Map(staffInputs.map((s) => [s.id, s.resignDate]));

  return NextResponse.json({ weekStart: weekStartStr, weekEnd: weekEndStr, closed: false, rows: hideResignedZeroPay(rows, resignDateById) });
}
