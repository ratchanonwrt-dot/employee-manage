import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { datesOfMonth, dateKey, resolveForDate, OT_RATE_PER_DAY } from "@/lib/shiftCoverage";
import type { Weekday, ShiftStatus } from "@prisma/client";

function parseDate(s: string) {
  return new Date(`${s}T00:00:00.000Z`);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  // Salary data — HR only, not branch managers.
  const staff = await requireStaff(["SUPER_ADMIN"]);
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const startStr = req.nextUrl.searchParams.get("start");
  const endStr = req.nextUrl.searchParams.get("end");
  if (!startStr || !endStr || !DATE_RE.test(startStr) || !DATE_RE.test(endStr)) {
    return NextResponse.json({ error: "กรุณาระบุวันที่เริ่ม-สิ้นสุด (YYYY-MM-DD)" }, { status: 400 });
  }
  if (startStr.slice(0, 7) !== endStr.slice(0, 7)) {
    return NextResponse.json({ error: "ช่วงวันที่ต้องอยู่ในเดือนเดียวกัน" }, { status: 400 });
  }
  const rangeStart = parseDate(startStr);
  const rangeEnd = parseDate(endStr);
  if (rangeStart > rangeEnd) {
    return NextResponse.json({ error: "วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด" }, { status: 400 });
  }

  const month = startStr.slice(0, 7);
  const monthDates = datesOfMonth(month);
  const first = monthDates[0];
  const last = monthDates[monthDates.length - 1];

  const [staffList, branches, assignments, overrides] = await Promise.all([
    prisma.employee.findMany({
      where: { isActive: true },
      select: { id: true, name: true, employeeType: true, salary: true },
      orderBy: [{ employeeType: "asc" }, { name: "asc" }],
    }),
    prisma.branch.findMany({ where: { isActive: true } }),
    prisma.weeklyShiftAssignment.findMany(),
    prisma.dailyShiftOverride.findMany({ where: { date: { gte: first, lte: last } } }),
  ]);

  const weeklyByStaff = new Map<string, Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null }>>>();
  for (const a of assignments) {
    const m = weeklyByStaff.get(a.employeeId) ?? {};
    m[a.day] = { status: a.status, branchId: a.branchId };
    weeklyByStaff.set(a.employeeId, m);
  }
  const overrideByKey = new Map(overrides.map((o) => [`${o.employeeId}:${dateKey(o.date)}`, o]));
  const branchById = new Map(branches.map((b) => [b.id, b]));

  const rows = staffList.map((s) => {
    const weekly = weeklyByStaff.get(s.id) ?? {};

    // Total actual work days across the WHOLE month — the denominator for prorating salary.
    let monthlyWorkDays = 0;
    for (const d of monthDates) {
      const override = overrideByKey.get(`${s.id}:${dateKey(d)}`) ?? null;
      if (resolveForDate(d, weekly, override).status === "WORKING") monthlyWorkDays++;
    }

    let rangeWorkDays = 0;
    let rangeOffDays = 0;
    let otDays = 0;
    let transportTotal = 0;
    for (const d of monthDates) {
      if (d < rangeStart || d > rangeEnd) continue;
      const override = overrideByKey.get(`${s.id}:${dateKey(d)}`) ?? null;
      const actual = resolveForDate(d, weekly, override);
      if (actual.status === "WORKING") {
        rangeWorkDays++;
        const branch = actual.branchId ? branchById.get(actual.branchId) : null;
        if (s.employeeType === "ROTATING" && branch?.transportPerTrip != null) {
          transportTotal += Number(branch.transportPerTrip) * 2;
        }
        // OT = originally scheduled OFF (per the weekly pattern, ignoring the override)
        // but actually worked today because of the override.
        const scheduled = resolveForDate(d, weekly, null);
        if (s.employeeType !== "PART_TIME" && scheduled.status === "OFF") otDays++;
      } else if (actual.status === "OFF") {
        rangeOffDays++;
      }
    }

    const salary = s.salary != null ? Number(s.salary) : 0;
    let basePay: number;
    if (s.employeeType === "PART_TIME") {
      basePay = salary * rangeWorkDays; // salary field = day/shift rate for PT
    } else {
      basePay = monthlyWorkDays > 0 ? salary * (rangeWorkDays / monthlyWorkDays) : 0;
    }
    const otPay = s.employeeType === "PART_TIME" ? 0 : otDays * OT_RATE_PER_DAY;
    const totalPay = basePay + otPay + transportTotal;

    return {
      id: s.id,
      name: s.name,
      employeeType: s.employeeType,
      salary,
      monthlyWorkDays,
      rangeWorkDays,
      rangeOffDays,
      otDays,
      basePay: Math.round(basePay * 100) / 100,
      otPay,
      transportTotal,
      totalPay: Math.round(totalPay * 100) / 100,
    };
  });

  return NextResponse.json({ start: startStr, end: endStr, otRate: OT_RATE_PER_DAY, rows });
}
