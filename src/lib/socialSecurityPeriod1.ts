import type { PayrollAdjustmentType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { usesAutoSocialSecurity, unpaidLeaveByEmployee, type AutoSocialSecurityInput } from "@/lib/payrollCalc";

/** Per-employee social security actually deducted in a month's Period 1, read
 * off the frozen closed run so Period 2 is capped against what was really
 * taken (not against a figure someone may have edited since). Empty map when
 * Period 1 isn't closed yet — callers then fall back to the configured amount
 * via socialSecurityAlreadyThisMonth(). */
export async function loadPeriod1SocialSecurity(kind: "branch" | "factory", month: string): Promise<Map<string, number>> {
  const [y, m] = month.split("-").map(Number);
  const periodStart = new Date(Date.UTC(y, m - 1, 1));
  const map = new Map<string, number>();

  if (kind === "branch") {
    const run = await prisma.payrollRun.findUnique({
      where: { periodType_periodStart: { periodType: "BRANCH_PERIOD_1", periodStart } },
      select: { lines: { select: { employeeId: true, socialSecurityDeduction: true } } },
    });
    for (const l of run?.lines ?? []) map.set(l.employeeId, Number(l.socialSecurityDeduction));
  } else {
    const run = await prisma.payrollRun.findUnique({
      where: { periodType_periodStart: { periodType: "FACTORY_PERIOD_1", periodStart } },
      select: { factoryLines: { select: { employeeId: true, socialSecurityDeduction: true } } },
    });
    for (const l of run?.factoryLines ?? []) map.set(l.employeeId, Number(l.socialSecurityDeduction));
  }
  return map;
}

/** Inputs for automatic social security (see usesAutoSocialSecurity), or
 * undefined for a month that still uses HR-typed amounts. `monthAdjustmentRows`
 * must be the WHOLE month's ledger — every payroll route already loads that. */
export async function loadAutoSocialSecurity(
  kind: "branch" | "factory",
  month: string,
  monthAdjustmentRows: { employeeId: string; type: PayrollAdjustmentType; amount: unknown; date: Date }[]
): Promise<AutoSocialSecurityInput | undefined> {
  if (!usesAutoSocialSecurity(month)) return undefined;
  const [y, m] = month.split("-").map(Number);
  const periodStart = new Date(Date.UTC(y, m - 1, 1));
  const period1BasePayById = new Map<string, number>();
  const period1WorkedDaysById = new Map<string, number>();
  if (kind === "branch") {
    const run = await prisma.payrollRun.findUnique({
      where: { periodType_periodStart: { periodType: "BRANCH_PERIOD_1", periodStart } },
      select: { lines: { select: { employeeId: true, basePay: true, rangeWorkDays: true, holidayDays: true } } },
    });
    for (const l of run?.lines ?? []) {
      period1BasePayById.set(l.employeeId, Number(l.basePay));
      period1WorkedDaysById.set(l.employeeId, l.rangeWorkDays - l.holidayDays);
    }
  } else {
    const run = await prisma.payrollRun.findUnique({
      where: { periodType_periodStart: { periodType: "FACTORY_PERIOD_1", periodStart } },
      select: { factoryLines: { select: { employeeId: true, basePay: true } } },
    });
    for (const l of run?.factoryLines ?? []) period1BasePayById.set(l.employeeId, Number(l.basePay));
  }
  return {
    period1BasePayById,
    period1WorkedDaysById,
    period1HolidayDaysById: monthAdjustmentRows
      .filter((r) => r.type === "HOLIDAY" && r.date.getUTCDate() <= 15)
      .reduce((m, r) => m.set(r.employeeId, (m.get(r.employeeId) ?? 0) + 1), new Map<string, number>()),
    monthUnpaidLeaveById: unpaidLeaveByEmployee(monthAdjustmentRows.map((r) => ({ employeeId: r.employeeId, type: r.type, amount: Number(r.amount) }))),
    period1UnpaidLeaveById: unpaidLeaveByEmployee(
      monthAdjustmentRows.filter((r) => r.date.getUTCDate() <= 15).map((r) => ({ employeeId: r.employeeId, type: r.type, amount: Number(r.amount) }))
    ),
  };
}
