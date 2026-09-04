import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { dateKey } from "@/lib/shiftCoverage";

// No bank-transfer summary panel for factory yet (unlike branch's
// ClosedPeriodBankPanel) even though FactoryEmployee now has bank fields —
// this stays a straight read-back of the closed run's line items only.
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("report.factoryPayroll.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const run = await prisma.payrollRun.findUnique({
    where: { id: params.id },
    include: {
      closedByUser: { select: { name: true } },
      factoryLines: true,
    },
  });
  if (!run) return NextResponse.json({ error: "ไม่พบรอบจ่ายเงินเดือน" }, { status: 404 });

  return NextResponse.json({
    id: run.id,
    periodType: run.periodType,
    periodStart: dateKey(run.periodStart),
    periodEnd: dateKey(run.periodEnd),
    payDate: dateKey(run.payDate),
    closedAt: run.closedAt,
    closedByName: run.closedByUser.name,
    note: run.note,
    missingBankDetails: [] as string[],
    accountSummary: [] as unknown[],
    lines: run.factoryLines.map((l) => ({
      id: l.employeeId,
      name: l.employeeName,
      salary: Number(l.salary),
      paidCalendarDays: Number(l.paidCalendarDays),
      rangeWorkDays: l.rangeWorkDays,
      otHours: Number(l.otHours),
      basePay: Number(l.basePay),
      otPay: Number(l.otPay),
      holidayPay: Number(l.holidayPay),
      adjustmentDeduction: Number(l.adjustmentDeduction),
      utilityDeduction: Number(l.utilityDeduction),
      socialSecurityDeduction: Number(l.socialSecurityDeduction),
      withholdingTax: Number(l.withholdingTax),
      totalPay: Number(l.totalPay),
    })),
  });
}
