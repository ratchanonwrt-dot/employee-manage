import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { datesOfMonth, dateKey, resolveForDate, OT_RATE_PER_DAY } from "@/lib/shiftCoverage";
import type { Weekday, ShiftStatus } from "@prisma/client";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  // Salary data — HR only, same gate as /api/payroll.
  const staff = await requireStaff(["SUPER_ADMIN"]);
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const monthsParam = req.nextUrl.searchParams.get("months");
  const months = (monthsParam ? monthsParam.split(",") : []).filter((m) => MONTH_RE.test(m));
  if (months.length === 0) return NextResponse.json({ error: "กรุณาระบุเดือน (months=YYYY-MM,...)" }, { status: 400 });

  const employee = await prisma.employee.findUnique({ where: { id: params.id } });
  if (!employee) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });

  const allDates = months.flatMap((m) => datesOfMonth(m));
  const first = allDates[0];
  const last = allDates[allDates.length - 1];

  const [branches, assignments, overrides] = await Promise.all([
    prisma.branch.findMany({ where: { isActive: true } }),
    prisma.weeklyShiftAssignment.findMany({ where: { employeeId: params.id } }),
    prisma.dailyShiftOverride.findMany({ where: { employeeId: params.id, date: { gte: first, lte: last } } }),
  ]);

  const weekly: Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null }>> = {};
  for (const a of assignments) weekly[a.day] = { status: a.status, branchId: a.branchId };
  const overrideByDate = new Map(overrides.map((o) => [dateKey(o.date), o]));
  const branchById = new Map(branches.map((b) => [b.id, b]));

  const salary = employee.salary != null ? Number(employee.salary) : 0;

  const results = months.map((month) => {
    const dates = datesOfMonth(month);
    const branchDays = new Map<string, number>();
    let workDays = 0;
    let offDays = 0;
    let availableDays = 0;
    let otDays = 0;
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
        const scheduled = resolveForDate(d, weekly, null);
        if (employee.employeeType !== "PART_TIME" && scheduled.status === "OFF") otDays++;
      } else if (actual.status === "OFF") {
        offDays++;
      } else if (actual.status === "AVAILABLE") {
        availableDays++;
      }
    }

    const basePay = employee.employeeType === "PART_TIME" ? salary * workDays : salary; // full month = full salary
    const otPay = employee.employeeType === "PART_TIME" ? 0 : otDays * OT_RATE_PER_DAY;
    const totalPay = basePay + otPay + transportTotal;

    return {
      month,
      workDays,
      offDays,
      availableDays,
      otDays,
      basePay: Math.round(basePay * 100) / 100,
      otPay,
      transportTotal,
      totalPay: Math.round(totalPay * 100) / 100,
      minDaysOff: employee.minDaysOffPerMonth,
      offDeficit: Math.max(0, employee.minDaysOffPerMonth - offDays),
      branches: Array.from(branchDays.entries())
        .map(([name, days]) => ({ name, days }))
        .sort((a, b) => b.days - a.days),
    };
  });

  return NextResponse.json({
    employee: { id: employee.id, name: employee.name, employeeType: employee.employeeType, salary },
    months: results,
  });
}
