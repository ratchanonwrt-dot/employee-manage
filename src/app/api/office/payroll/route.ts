import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfMonth } from "@/lib/shiftCoverage";
import { buildAdjustmentMap, nextMonthStr, computeOfficePayrollRows, fieldValueAsOfRangeEnd, hideResignedZeroPay, usesAutoSocialSecurity } from "@/lib/payrollCalc";
import { loadPostRangeChangeLogs } from "@/lib/salaryAsOf";
import { loadTaxOverrides } from "@/lib/monthlyTaxOverride";

const MONTH_RE = /^\d{4}-\d{2}$/;

export async function GET(req: NextRequest) {
  const staff = await requirePermission("report.officePayroll.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const month = req.nextUrl.searchParams.get("month");
  if (!month || !MONTH_RE.test(month)) {
    return NextResponse.json({ error: "กรุณาระบุเดือน (YYYY-MM)" }, { status: 400 });
  }

  const monthDates = datesOfMonth(month);
  const first = monthDates[0];
  const last = monthDates[monthDates.length - 1];
  const [ny, nm] = nextMonthStr(month).split("-").map(Number);
  const payDate = new Date(Date.UTC(ny, nm - 1, 1)).toISOString().slice(0, 10);

  // A closed period always wins — never recompute live once it's locked.
  const existingRun = await prisma.payrollRun.findUnique({
    where: { periodType_periodStart: { periodType: "OFFICE_MONTHLY", periodStart: first } },
    include: { officeLines: { include: { employee: { select: { resignDate: true } } } }, closedByUser: { select: { name: true } } },
  });
  if (existingRun) {
    const closedRows = existingRun.officeLines.map((l) => ({
      id: l.employeeId,
      name: l.employeeName,
      position: null,
      salary: Number(l.salary),
      paidCalendarDays: Number(l.paidCalendarDays),
      leaveDays: l.leaveCount,
      basePay: Number(l.basePay),
      otPay: Number(l.otPay),
      holidayPay: Number(l.holidayPay),
      transportPay: Number(l.transportPay),
      otherIncomeAmount: Number(l.otherIncomeAmount),
      adjustmentDeduction: Number(l.adjustmentDeduction),
      advanceAmount: Number(l.advanceAmount),
      tiktokCommission: Number(l.tiktokCommission),
      socialSecurityDeduction: Number(l.socialSecurityDeduction),
      socialSecurityWage: l.socialSecurityWage != null ? Number(l.socialSecurityWage) : null,
      withholdingTax: Number(l.withholdingTax),
      totalPay: Number(l.totalPay),
    }));
    const resignDateById = new Map(existingRun.officeLines.map((l) => [l.employeeId, l.employee.resignDate]));
    return NextResponse.json({
      month,
      payDate: existingRun.payDate.toISOString().slice(0, 10),
      closed: true,
      payrollRunId: existingRun.id,
      closedAt: existingRun.closedAt,
      closedByName: existingRun.closedByUser.name,
      rows: hideResignedZeroPay(closedRows, resignDateById),
    });
  }

  const [employees, adjustmentRows] = await Promise.all([
    prisma.officeEmployee.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        position: true,
        salary: true,
        hireDate: true,
        resignDate: true,
        isFreelance: true,
        socialSecurityEnabled: true,
        socialSecurityAmount: true,
        otherIncomeAmount: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.officePayrollAdjustment.findMany({ where: { date: { gte: first, lte: last } } }),
  ]);

  const adjustments = buildAdjustmentMap(adjustmentRows.map((a) => ({ employeeId: a.employeeId, type: a.type, amount: Number(a.amount) })));

  // Only APPROVED commissions ever reach payroll — an unvouched entry is just
  // a claim, same reasoning as every other approval gate in this app.
  const approvedCommissions = await prisma.tiktokCommission.groupBy({
    by: ["employeeId"],
    where: { date: { gte: first, lte: last }, approvedAt: { not: null } },
    _sum: { commissionAmount: true },
  });
  const tiktokCommissionByEmployee = new Map(approvedCommissions.map((c) => [c.employeeId, Number(c._sum.commissionAmount ?? 0)]));

  // A raise typed after this month already ended must not bounce its pay.
  const postRangeLogs = await loadPostRangeChangeLogs("office", last);
  const salaryAsOf = fieldValueAsOfRangeEnd(postRangeLogs, last, "salary");

  const rows = computeOfficePayrollRows({
    monthDates,
    employees: employees.map((e) => ({
      id: e.id,
      name: e.name,
      position: e.position,
      salary: salaryAsOf.has(e.id) ? (salaryAsOf.get(e.id) ?? 0) : e.salary != null ? Number(e.salary) : 0,
      hireDate: e.hireDate,
      resignDate: e.resignDate,
      isFreelance: e.isFreelance,
      socialSecurityEnabled: e.socialSecurityEnabled,
      socialSecurityAmount: e.socialSecurityAmount != null ? Number(e.socialSecurityAmount) : null,
      otherIncomeAmount: e.otherIncomeAmount != null ? Number(e.otherIncomeAmount) : null,
    })),
    adjustments,
    tiktokCommissionByEmployee,
    taxOverrideById: await loadTaxOverrides("office", month),
    autoSocialSecurity: usesAutoSocialSecurity(month),
  });

  const resignDateById = new Map(employees.map((e) => [e.id, e.resignDate]));

  return NextResponse.json({ month, payDate, closed: false, rows: hideResignedZeroPay(rows, resignDateById) });
}
