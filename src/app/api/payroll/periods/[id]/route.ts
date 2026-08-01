import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { dateKey } from "@/lib/shiftCoverage";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("report.payroll.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const run = await prisma.payrollRun.findUnique({
    where: { id: params.id },
    include: {
      closedByUser: { select: { name: true } },
      lines: { include: { employee: { select: { bankAccountNumber: true } } } },
    },
  });
  if (!run) return NextResponse.json({ error: "ไม่พบรอบจ่ายเงินเดือน" }, { status: 404 });

  const missingBankDetails = run.lines.filter((l) => Number(l.totalPay) > 0 && !l.employee.bankAccountNumber).map((l) => l.employeeName);

  return NextResponse.json({
    id: run.id,
    periodType: run.periodType,
    periodStart: dateKey(run.periodStart),
    periodEnd: dateKey(run.periodEnd),
    payDate: dateKey(run.payDate),
    transportAdvanceMonth: run.transportAdvanceMonth,
    closedAt: run.closedAt,
    closedByName: run.closedByUser.name,
    note: run.note,
    missingBankDetails,
    lines: run.lines.map((l) => ({
      id: l.employeeId,
      name: l.employeeName,
      employeeType: l.employeeType,
      salary: Number(l.salary),
      monthlyWorkDays: l.monthlyWorkDays,
      rangeWorkDays: l.rangeWorkDays,
      rangeOffDays: l.rangeOffDays,
      otDays: l.otDays,
      halfDays: l.halfDays,
      basePay: Number(l.basePay),
      otPay: Number(l.otPay),
      transportTotal: Number(l.transportTotal),
      utilityDeduction: Number(l.utilityDeduction),
      totalPay: Number(l.totalPay),
    })),
  });
}
