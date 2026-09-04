import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { dateKey } from "@/lib/shiftCoverage";
import { roundMoney } from "@/lib/payrollCalc";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("report.payroll.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const run = await prisma.payrollRun.findUnique({
    where: { id: params.id },
    include: {
      closedByUser: { select: { name: true } },
      lines: { include: { employee: { select: { bankName: true, bankAccountNumber: true, bankAccountName: true } } } },
    },
  });
  if (!run) return NextResponse.json({ error: "ไม่พบรอบจ่ายเงินเดือน" }, { status: 404 });

  const payableLines = run.lines.filter((l) => Number(l.totalPay) > 0);
  const missingBankDetails = payableLines.filter((l) => !l.employee.bankAccountNumber).map((l) => l.employeeName);

  // Multiple employees sometimes share one bank account (a group receives it and
  // splits it themselves) — consolidate so accounting sees exactly how much to
  // transfer per account instead of several redundant line items.
  const accountGroups = new Map<string, { bankName: string; bankAccountNumber: string; bankAccountName: string; total: number; members: { name: string; amount: number }[] }>();
  for (const l of payableLines) {
    if (!l.employee.bankAccountNumber) continue;
    const key = l.employee.bankAccountNumber;
    const group = accountGroups.get(key) ?? {
      bankName: l.employee.bankName ?? "",
      bankAccountNumber: l.employee.bankAccountNumber,
      bankAccountName: l.employee.bankAccountName ?? "",
      total: 0,
      members: [],
    };
    group.total += Number(l.totalPay);
    group.members.push({ name: l.employeeName, amount: roundMoney(Number(l.totalPay)) });
    accountGroups.set(key, group);
  }
  const accountSummary = Array.from(accountGroups.values())
    .map((g) => ({ ...g, total: roundMoney(g.total) }))
    .sort((a, b) => b.total - a.total);

  return NextResponse.json({
    id: run.id,
    periodType: run.periodType,
    periodStart: dateKey(run.periodStart),
    periodEnd: dateKey(run.periodEnd),
    payDate: dateKey(run.payDate),
    closedAt: run.closedAt,
    closedByName: run.closedByUser.name,
    note: run.note,
    missingBankDetails,
    accountSummary,
    lines: run.lines.map((l) => ({
      id: l.employeeId,
      name: l.employeeName,
      employeeType: l.employeeType,
      salary: Number(l.salary),
      monthlyWorkDays: l.monthlyWorkDays,
      rangeWorkDays: l.rangeWorkDays,
      rangeOffDays: l.rangeOffDays,
      leaveDays: l.leaveDays,
      otDays: l.otDays,
      holidayDays: l.holidayDays,
      halfDays: l.halfDays,
      basePay: Number(l.basePay),
      otPay: Number(l.otPay),
      holidayPay: Number(l.holidayPay),
      transportPay: Number(l.transportTotal),
      otherIncomeAmount: Number(l.otherIncomeAmount),
      adjustmentDeduction: Number(l.adjustmentDeduction),
      utilityDeduction: Number(l.utilityDeduction),
      totalPay: Number(l.totalPay),
    })),
  });
}

/** Undoes a permanent close ("ยกเลิกการปิดรอบ") — deletes the frozen run so the
 * period goes back to a live, editable estimate. Manager-only (see
 * payroll.period.reopen in seed.ts): HR can close a period but not undo one on
 * its own, since the whole point of closing is that HR's job on it is done. */
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("payroll.period.reopen");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const run = await prisma.payrollRun.findUnique({ where: { id: params.id } });
  if (!run) return NextResponse.json({ error: "ไม่พบรอบจ่ายเงินเดือน" }, { status: 404 });

  await prisma.$transaction([
    prisma.payrollRunLine.deleteMany({ where: { payrollRunId: params.id } }),
    prisma.payrollRun.delete({ where: { id: params.id } }),
  ]);

  return NextResponse.json({ ok: true });
}
