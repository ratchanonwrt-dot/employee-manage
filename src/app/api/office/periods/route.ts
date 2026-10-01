import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfMonth, dateKey } from "@/lib/shiftCoverage";
import { buildAdjustmentMap, computeOfficePayrollRows, derivePeriodDates, fieldValueAsOfRangeEnd, usesAutoSocialSecurity } from "@/lib/payrollCalc";
import { loadPostRangeChangeLogs } from "@/lib/salaryAsOf";
import { loadTaxOverrides } from "@/lib/monthlyTaxOverride";

export async function GET() {
  const staff = await requirePermission("report.officePayroll.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const runs = await prisma.payrollRun.findMany({
    where: { periodType: "OFFICE_MONTHLY" },
    orderBy: { periodStart: "desc" },
    include: { closedByUser: { select: { name: true } }, _count: { select: { officeLines: true } } },
  });

  return NextResponse.json({
    runs: runs.map((r) => ({
      id: r.id,
      periodType: r.periodType,
      periodStart: dateKey(r.periodStart),
      periodEnd: dateKey(r.periodEnd),
      payDate: dateKey(r.payDate),
      closedAt: r.closedAt,
      closedByName: r.closedByUser.name,
      employeeCount: r._count.officeLines,
    })),
  });
}

const postSchema = z.object({
  periodType: z.literal("OFFICE_MONTHLY"),
  month: z.string(),
  note: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("payroll.period.close");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const { periodType, month, note } = parsed.data;

  let periodStart: Date, periodEnd: Date, payDate: Date;
  try {
    ({ periodStart, periodEnd, payDate } = derivePeriodDates(periodType, { month }));
  } catch {
    return NextResponse.json({ error: "กรุณาระบุเดือนให้ถูกต้อง" }, { status: 400 });
  }

  // OFFICE has no branch concept and no manager-approval workflow for its
  // ledger yet (unlike branch/factory) — nothing to gate on before closing.
  const monthDates = datesOfMonth(month);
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
    prisma.officePayrollAdjustment.findMany({ where: { date: { gte: periodStart, lte: periodEnd } } }),
  ]);
  const adjustments = buildAdjustmentMap(adjustmentRows.map((a) => ({ employeeId: a.employeeId, type: a.type, amount: Number(a.amount) })));

  // Only APPROVED commissions ever reach payroll, and this frozen amount can
  // never be revisited after close — an approval that lands after this month
  // is closed needs the same kind of manual correction any other late-typed
  // entry does.
  const approvedCommissions = await prisma.tiktokCommission.groupBy({
    by: ["employeeId"],
    where: { date: { gte: periodStart, lte: periodEnd }, approvedAt: { not: null } },
    _sum: { commissionAmount: true },
  });
  const tiktokCommissionByEmployee = new Map(approvedCommissions.map((c) => [c.employeeId, Number(c._sum.commissionAmount ?? 0)]));

  // A raise typed after this month already ended (closing happens on/after
  // the 1st of the next month) must not bounce the frozen amounts.
  const postRangeLogs = await loadPostRangeChangeLogs("office", periodEnd);
  const salaryAsOf = fieldValueAsOfRangeEnd(postRangeLogs, periodEnd, "salary");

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

  try {
    const run = await prisma.$transaction(async (tx) => {
      const created = await tx.payrollRun.create({
        data: {
          periodType,
          periodStart,
          periodEnd,
          payDate,
          otRate: 0,
          closedByUserId: staff.accountId,
          note,
        },
      });
      await tx.officePayrollRunLine.createMany({
        data: rows.map((r) => ({
          payrollRunId: created.id,
          employeeId: r.id,
          employeeName: r.name,
          salary: r.salary,
          paidCalendarDays: r.paidCalendarDays,
          otPay: r.otPay,
          holidayPay: r.holidayPay,
          transportPay: r.transportPay,
          otherIncomeAmount: r.otherIncomeAmount,
          adjustmentDeduction: r.adjustmentDeduction,
          advanceAmount: r.advanceAmount,
          tiktokCommission: r.tiktokCommission,
          leaveCount: r.leaveDays,
          basePay: r.basePay,
          socialSecurityDeduction: r.socialSecurityDeduction,
          socialSecurityWage: r.socialSecurityWage,
          withholdingTax: r.withholdingTax,
          totalPay: r.totalPay,
        })),
      });
      return created;
    });
    return NextResponse.json({ ok: true, payrollRunId: run.id });
  } catch (err: unknown) {
    if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
      return NextResponse.json({ error: "ปิดรอบนี้ไปแล้ว" }, { status: 409 });
    }
    throw err;
  }
}
