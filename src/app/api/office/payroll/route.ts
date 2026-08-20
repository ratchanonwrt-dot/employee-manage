import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfMonth } from "@/lib/shiftCoverage";
import { buildAdjustmentMap, withinEmployment, nextMonthStr, STANDARD_MONTH_DAYS } from "@/lib/payrollCalc";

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

  const [employees, adjustmentRows] = await Promise.all([
    prisma.officeEmployee.findMany({
      where: { isActive: true },
      select: { id: true, name: true, position: true, salary: true, hireDate: true, resignDate: true },
      orderBy: { name: "asc" },
    }),
    prisma.officePayrollAdjustment.findMany({ where: { date: { gte: first, lte: last } } }),
  ]);

  const adjustments = buildAdjustmentMap(adjustmentRows.map((a) => ({ employeeId: a.employeeId, type: a.type, amount: Number(a.amount) })));

  const rows = employees.map((e) => {
    let paidCalendarDays = 0;
    for (const d of monthDates) {
      if (!withinEmployment(d, e.hireDate, e.resignDate)) continue;
      paidCalendarDays++;
    }

    const salary = e.salary != null ? Number(e.salary) : 0;
    const basePay = salary * (paidCalendarDays / STANDARD_MONTH_DAYS);

    const adj = adjustments.get(e.id);
    const otPay = adj?.otAmount ?? 0;
    const leaveDays = adj?.leaveCount ?? 0;

    // OFFICE never deducts anything — no adjustmentDeduction, no SS, no WHT,
    // no utility. totalPay is always basePay + otPay.
    const totalPay = basePay + otPay;

    return {
      id: e.id,
      name: e.name,
      position: e.position,
      salary,
      paidCalendarDays,
      leaveDays,
      basePay: Math.round(basePay * 100) / 100,
      otPay: Math.round(otPay * 100) / 100,
      totalPay: Math.round(totalPay * 100) / 100,
    };
  });

  return NextResponse.json({ month, payDate, rows });
}
