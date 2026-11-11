import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfMonth, dateKey } from "@/lib/shiftCoverage";
import { buildAdjustmentMap, selectAdjustmentRowsForPeriod, computeFactoryPayrollRows, buildUtilityShares, derivePeriodDates, fieldValueAsOfRangeEnd, type FactoryAttendanceRecord } from "@/lib/payrollCalc";
import { loadPostRangeChangeLogs } from "@/lib/salaryAsOf";
import { loadPeriod1SocialSecurity, loadAutoSocialSecurity } from "@/lib/socialSecurityPeriod1";
import { loadTaxOverrides, loadPeriod1Withholding } from "@/lib/monthlyTaxOverride";
import type { PayrollPeriodType } from "@prisma/client";

export async function GET(req: NextRequest) {
  const staff = await requirePermission("report.factoryPayroll.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const periodType = req.nextUrl.searchParams.get("periodType") as PayrollPeriodType | null;
  const runs = await prisma.payrollRun.findMany({
    where: { periodType: periodType ?? { in: ["FACTORY_PERIOD_1", "FACTORY_PERIOD_2"] } },
    orderBy: { periodStart: "desc" },
    include: { closedByUser: { select: { name: true } }, _count: { select: { factoryLines: true } } },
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
      employeeCount: r._count.factoryLines,
    })),
  });
}

const postSchema = z.object({
  periodType: z.enum(["FACTORY_PERIOD_1", "FACTORY_PERIOD_2"]),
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
    return NextResponse.json({ error: "กรุณาระบุเดือนให้ตรงกับ periodType" }, { status: 400 });
  }

  // Factory has no branch-confirmation concept (no branches) — the only close
  // gate is that every OT/ขาด/ลา/เบิก ledger entry in this period range must
  // already be Manager-approved via the Approvals page.
  const unapprovedAdjustmentCount = await prisma.factoryPayrollAdjustment.count({
    where: { date: { gte: periodStart, lte: periodEnd }, approvedAt: null },
  });
  if (unapprovedAdjustmentCount > 0) {
    return NextResponse.json({ error: "ยังมีรายการที่ Manager ยังไม่ Approve ปิดรอบไม่ได้", unapprovedAdjustmentCount }, { status: 409 });
  }

  const monthDates = datesOfMonth(month);
  const first = monthDates[0];
  const last = monthDates[monthDates.length - 1];
  const isSecondHalf = periodType === "FACTORY_PERIOD_2";
  const syntheticPeriodType = isSecondHalf ? "BRANCH_PERIOD_2" : "BRANCH_PERIOD_1";

  const [employees, attendance, rooms, bills, adjustmentRows] = await Promise.all([
    prisma.factoryEmployee.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        position: true,
        salary: true,
        roomId: true,
        hireDate: true,
        resignDate: true,
        socialSecurityEnabled: true,
        socialSecurityAmountPeriod1: true,
        socialSecurityAmountPeriod2: true,
        withholdingTaxEnabled: true,
      },
      orderBy: [{ position: "asc" }, { name: "asc" }],
    }),
    prisma.factoryDailyAttendance.findMany({ where: { date: { gte: first, lte: last } } }),
    prisma.factoryRoom.findMany({ include: { occupants: { where: { isActive: true }, select: { id: true } } } }),
    prisma.factoryRoomUtilityBill.findMany({ where: { month } }),
    prisma.factoryPayrollAdjustment.findMany({ where: { date: { gte: first, lte: last } } }),
  ]);

  const utilityShares = buildUtilityShares(
    rooms.map((r) => ({ id: r.id, occupantIds: r.occupants.map((o) => o.id), chargeable: r.location === "OUTSIDE_FACTORY" })),
    bills.map((b) => ({ roomId: b.roomId, totalBill: Number(b.totalBill), occupantIds: b.occupantIds }))
  );
  const relevantAdjustmentRows = selectAdjustmentRowsForPeriod(adjustmentRows, {
    periodType: syntheticPeriodType,
    rangeStart: periodStart,
    rangeEnd: periodEnd,
    monthStart: first,
    monthEnd: last,
  });
  const adjustments = buildAdjustmentMap(relevantAdjustmentRows.map((a) => ({ employeeId: a.employeeId, type: a.type, amount: Number(a.amount) })));

  const attendanceByEmployee = new Map<string, FactoryAttendanceRecord[]>();
  for (const a of attendance) {
    const list = attendanceByEmployee.get(a.employeeId) ?? [];
    list.push({ date: a.date, status: a.status, otHours: Number(a.otHours) });
    attendanceByEmployee.set(a.employeeId, list);
  }

  // A raise typed after this period already ended (closing happens days after
  // the period's last day) must not bounce the frozen amounts.
  const postRangeLogs = await loadPostRangeChangeLogs("factory", periodEnd);
  const salaryAsOf = fieldValueAsOfRangeEnd(postRangeLogs, periodEnd, "salary");

  const rows = computeFactoryPayrollRows({
    monthDates,
    rangeStart: periodStart,
    rangeEnd: periodEnd,
    employees: employees.map((e) => ({
      id: e.id,
      name: e.name,
      position: e.position,
      salary: salaryAsOf.has(e.id) ? (salaryAsOf.get(e.id) ?? 0) : e.salary != null ? Number(e.salary) : 0,
      roomId: e.roomId,
      hireDate: e.hireDate,
      resignDate: e.resignDate,
      socialSecurityEnabled: e.socialSecurityEnabled,
      socialSecurityAmountPeriod1: e.socialSecurityAmountPeriod1 != null ? Number(e.socialSecurityAmountPeriod1) : null,
      socialSecurityAmountPeriod2: e.socialSecurityAmountPeriod2 != null ? Number(e.socialSecurityAmountPeriod2) : null,
      withholdingTaxEnabled: e.withholdingTaxEnabled,
    })),
    attendanceByEmployee,
    adjustments,
    utilityShares,
    applyUtilityDeduction: isSecondHalf,
    isSecondHalf,
    socialSecurityPeriod1ById: isSecondHalf ? await loadPeriod1SocialSecurity("factory", month!) : undefined,
    taxOverrideById: await loadTaxOverrides("factory", month!),
    withholdingPeriod1ById: isSecondHalf ? await loadPeriod1Withholding("factory", month!) : undefined,
    autoSocialSecurity: await loadAutoSocialSecurity("factory", month!, adjustmentRows),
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
      await tx.factoryPayrollRunLine.createMany({
        data: rows.map((r) => ({
          payrollRunId: created.id,
          employeeId: r.id,
          employeeName: r.name,
          salary: r.salary,
          paidCalendarDays: r.paidCalendarDays,
          rangeWorkDays: r.rangeWorkDays,
          otHours: r.otHours,
          otPay: r.otPay,
          holidayPay: r.holidayPay,
          transportPay: r.transportPay,
          otherIncomeAmount: r.otherIncomeAmount,
          adjustmentDeduction: r.adjustmentDeduction,
          advanceAmount: r.advanceAmount,
          utilityDeduction: r.utilityDeduction,
          socialSecurityDeduction: r.socialSecurityDeduction,
          socialSecurityWage: r.socialSecurityWage,
          withholdingTax: r.withholdingTax,
          basePay: r.basePay,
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
