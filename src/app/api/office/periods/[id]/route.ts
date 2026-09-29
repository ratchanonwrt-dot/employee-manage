import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { dateKey } from "@/lib/shiftCoverage";
import { roundMoney } from "@/lib/payrollCalc";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("report.officePayroll.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const run = await prisma.payrollRun.findUnique({
    where: { id: params.id },
    include: {
      closedByUser: { select: { name: true } },
      officeLines: { include: { employee: { select: { bankName: true, bankAccountNumber: true, bankAccountName: true } } } },
    },
  });
  if (!run) return NextResponse.json({ error: "ไม่พบรอบจ่ายเงินเดือน" }, { status: 404 });

  const payableLines = run.officeLines.filter((l) => Number(l.totalPay) > 0);
  const missingBankDetails = payableLines.filter((l) => !l.employee.bankAccountNumber).map((l) => l.employeeName);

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
    lines: run.officeLines.map((l) => ({
      id: l.employeeId,
      name: l.employeeName,
      salary: Number(l.salary),
      paidCalendarDays: Number(l.paidCalendarDays),
      leaveCount: l.leaveCount,
      basePay: Number(l.basePay),
      otPay: Number(l.otPay),
      totalPay: Number(l.totalPay),
    })),
  });
}

/** ยกเลิกการปิดรอบเงินเดือนออฟฟิส — เหมือน handler ของสาขา/โรงงาน (Manager เท่านั้น ตาม
 * payroll.period.reopen): ลบยอดที่ล็อกไว้ทิ้งทั้งหมด กลับเป็นยอดคำนวณสดที่แก้ได้ แล้วค่อยปิดใหม่. */
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("payroll.period.reopen");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const run = await prisma.payrollRun.findUnique({ where: { id: params.id }, select: { periodType: true } });
  if (!run) return NextResponse.json({ error: "ไม่พบรอบจ่ายเงินเดือน" }, { status: 404 });
  // endpoint ของออฟฟิสลบได้เฉพาะรอบออฟฟิส — กันไม่ให้ id ของรอบสาขา/โรงงานหลุดมาลบผ่านทางนี้
  if (run.periodType !== "OFFICE_MONTHLY") return NextResponse.json({ error: "รอบนี้ไม่ใช่รอบเงินเดือนออฟฟิส" }, { status: 400 });

  await prisma.$transaction([
    prisma.officePayrollRunLine.deleteMany({ where: { payrollRunId: params.id } }),
    prisma.payrollRun.delete({ where: { id: params.id } }),
  ]);

  return NextResponse.json({ ok: true });
}
