import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfMonth, dateKey, resolveForDate } from "@/lib/shiftCoverage";
import { buildAdjustmentMap, derivePeriodDates, roundMoney } from "@/lib/payrollCalc";
import type { PayrollRunLine, Weekday, ShiftStatus } from "@prisma/client";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("report.staffDetail.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const monthsParam = req.nextUrl.searchParams.get("months");
  const months = (monthsParam ? monthsParam.split(",") : []).filter((m) => MONTH_RE.test(m));
  if (months.length === 0) return NextResponse.json({ error: "กรุณาระบุเดือน (months=YYYY-MM,...)" }, { status: 400 });

  const employee = await prisma.employee.findUnique({ where: { id: params.id } });
  if (!employee) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });

  const allDates = months.flatMap((m) => datesOfMonth(m));
  const first = allDates[0];
  const last = allDates[allDates.length - 1];

  const [branches, assignments, overrides, adjustments] = await Promise.all([
    prisma.branch.findMany({ where: { isActive: true } }),
    prisma.weeklyShiftAssignment.findMany({ where: { employeeId: params.id } }),
    prisma.dailyShiftOverride.findMany({ where: { employeeId: params.id, date: { gte: first, lte: last } } }),
    prisma.branchPayrollAdjustment.findMany({ where: { employeeId: params.id, date: { gte: first, lte: last } } }),
  ]);

  const weekly: Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null }>> = {};
  for (const a of assignments) weekly[a.day] = { status: a.status, branchId: a.branchId };
  const overrideByDate = new Map(overrides.map((o) => [dateKey(o.date), o]));
  const branchById = new Map(branches.map((b) => [b.id, b]));
  const adjustmentsByMonth = new Map<string, typeof adjustments>();
  for (const a of adjustments) {
    const month = dateKey(a.date).slice(0, 7);
    const list = adjustmentsByMonth.get(month) ?? [];
    list.push(a);
    adjustmentsByMonth.set(month, list);
  }

  const salary = employee.salary != null ? Number(employee.salary) : 0;

  // Once a month's two branch periods are BOTH closed, that month is a real
  // paid fact, not an estimate — reading the frozen run lines instead of
  // recomputing from the employee's CURRENT salary is what stops a later
  // salary edit from silently rewriting what an already-closed month shows.
  // Looked up by CURRENT date range, not current employeeType — someone who is
  // PART_TIME today may have been ROTATING/FIXED (and paid through real closed
  // branch periods) in an earlier month, and gating this on their current type
  // would skip real frozen data for exactly the employees whose type changed.
  // A line only ever comes back for a month they were actually paid this way;
  // a PART_TIME-only history simply produces no lines here, same as before.
  const closedByMonth = new Map<string, { period1: PayrollRunLine | null; period2: PayrollRunLine | null }>();
  const periodStarts = months.map((m) => ({
    month: m,
    period1: derivePeriodDates("BRANCH_PERIOD_1", { month: m }).periodStart,
    period2: derivePeriodDates("BRANCH_PERIOD_2", { month: m }).periodStart,
  }));
  const closedRuns = await prisma.payrollRun.findMany({
    where: {
      periodType: { in: ["BRANCH_PERIOD_1", "BRANCH_PERIOD_2"] },
      periodStart: { in: periodStarts.flatMap((p) => [p.period1, p.period2]) },
    },
    include: { lines: { where: { employeeId: params.id } } },
  });
  for (const { month: m, period1, period2 } of periodStarts) {
    const run1 = closedRuns.find((r) => r.periodType === "BRANCH_PERIOD_1" && r.periodStart.getTime() === period1.getTime());
    const run2 = closedRuns.find((r) => r.periodType === "BRANCH_PERIOD_2" && r.periodStart.getTime() === period2.getTime());
    closedByMonth.set(m, { period1: run1?.lines[0] ?? null, period2: run2?.lines[0] ?? null });
  }

  const results = months.map((month) => {
    const dates = datesOfMonth(month);
    const branchDays = new Map<string, number>();
    let workDays = 0;
    let offDays = 0;
    let availableDays = 0;
    const adjustmentMap = buildAdjustmentMap(
      (adjustmentsByMonth.get(month) ?? []).map((a) => ({ employeeId: a.employeeId, type: a.type, amount: Number(a.amount) }))
    );
    const adj = adjustmentMap.get(params.id);
    const otDays = adj?.otCount ?? 0;
    const otPay = adj?.otAmount ?? 0;
    const holidayDays = adj?.holidayCount ?? 0;
    const holidayPay = adj?.holidayAmount ?? 0;
    const transportLedgerPay = adj?.transportPay ?? 0; // manual TRANSPORT_ADVANCE/TRANSPORT_REPAY ledger entries
    const otherIncomeAmount = adj?.otherIncomeAmount ?? 0;
    const adjustmentDeduction = adj?.deductionAmount ?? 0;
    // Informational live estimate from the destination branch's transportPerTrip,
    // independent of (and in addition to) the manual ledger entries above.
    let transportTotal = 0;

    for (const d of dates) {
      const override = overrideByDate.get(dateKey(d)) ?? null;
      const actual = resolveForDate(d, weekly, override);
      if (actual.status === "WORKING") {
        workDays++;
        const branch = actual.branchId ? branchById.get(actual.branchId) : null;
        if (branch) branchDays.set(branch.name, (branchDays.get(branch.name) ?? 0) + 1);
        if (employee.employeeType === "ROTATING" && branch?.transportPerTrip != null) {
          transportTotal += Number(branch.transportPerTrip) * 2;
        }
      } else if (actual.status === "OFF") {
        offDays++;
      } else if (actual.status === "AVAILABLE") {
        availableDays++;
      }
    }

    const basePay = employee.employeeType === "PART_TIME" ? salary * workDays : salary; // full month = full salary
    const totalPay = basePay + otPay + holidayPay + transportTotal + transportLedgerPay + otherIncomeAmount - adjustmentDeduction;

    const branches = Array.from(branchDays.entries())
      .map(([name, days]) => ({ name, days }))
      .sort((a, b) => b.days - a.days);

    // Both halves of this month were actually closed and paid — read what was
    // really recorded instead of the live estimate above, so this never moves
    // again no matter what the employee's salary looks like today.
    const closed = closedByMonth.get(month);
    if (closed?.period1 && closed?.period2) {
      const p1 = closed.period1;
      const p2 = closed.period2;
      const frozenOffDays = p1.rangeOffDays + p2.rangeOffDays;
      return {
        month,
        workDays: p1.rangeWorkDays + p2.rangeWorkDays,
        offDays: frozenOffDays,
        availableDays, // schedule-only, not a pay figure — stays live
        otDays: p1.otDays + p2.otDays,
        holidayDays: p1.holidayDays + p2.holidayDays,
        basePay: roundMoney(Number(p1.basePay) + Number(p2.basePay)),
        otPay: roundMoney(Number(p1.otPay) + Number(p2.otPay)),
        holidayPay: roundMoney(Number(p1.holidayPay) + Number(p2.holidayPay)),
        adjustmentDeduction: roundMoney(Number(p1.adjustmentDeduction) + Number(p2.adjustmentDeduction)),
        transportTotal: roundMoney(Number(p1.transportTotal) + Number(p2.transportTotal)),
        totalPay: roundMoney(Number(p1.totalPay) + Number(p2.totalPay)),
        minDaysOff: employee.minDaysOffPerMonth,
        offDeficit: Math.max(0, employee.minDaysOffPerMonth - frozenOffDays),
        branches,
        closed: true,
      };
    }

    return {
      month,
      workDays,
      offDays,
      availableDays,
      otDays,
      holidayDays,
      basePay: roundMoney(basePay),
      otPay: roundMoney(otPay),
      holidayPay: roundMoney(holidayPay),
      adjustmentDeduction: roundMoney(adjustmentDeduction),
      transportTotal: roundMoney(transportTotal),
      totalPay: roundMoney(totalPay),
      minDaysOff: employee.minDaysOffPerMonth,
      offDeficit: Math.max(0, employee.minDaysOffPerMonth - offDays),
      branches,
      closed: false,
    };
  });

  return NextResponse.json({
    employee: { id: employee.id, name: employee.name, employeeType: employee.employeeType, salary },
    months: results,
  });
}
