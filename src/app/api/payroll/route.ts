import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfMonth, dateKey, resolveForDate, OT_RATE_PER_DAY, HALF_DAY_RATE } from "@/lib/shiftCoverage";
import type { Weekday, ShiftStatus, ShiftLength } from "@prisma/client";

function parseDate(s: string) {
  return new Date(`${s}T00:00:00.000Z`);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Company covers this much of a dorm room's monthly bill; the remainder is
// split evenly among the room's current occupants — same rule as the
// factory-worker housing module.
const COMPANY_UTILITY_ALLOWANCE = 500;

export async function GET(req: NextRequest) {
  const staff = await requirePermission("report.payroll.view");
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

  const [staffList, branches, assignments, overrides, rooms, utilityBills] = await Promise.all([
    prisma.employee.findMany({
      where: { isActive: true },
      select: { id: true, name: true, employeeType: true, salary: true, roomId: true },
      orderBy: [{ employeeType: "asc" }, { name: "asc" }],
    }),
    prisma.branch.findMany({ where: { isActive: true } }),
    prisma.weeklyShiftAssignment.findMany(),
    prisma.dailyShiftOverride.findMany({ where: { date: { gte: first, lte: last } } }),
    prisma.staffRoom.findMany({ include: { occupants: { where: { isActive: true }, select: { id: true } } } }),
    prisma.staffRoomUtilityBill.findMany({ where: { month } }),
  ]);

  const weeklyByStaff = new Map<string, Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null; shiftLength: ShiftLength }>>>();
  for (const a of assignments) {
    const m = weeklyByStaff.get(a.employeeId) ?? {};
    m[a.day] = { status: a.status, branchId: a.branchId, shiftLength: a.shiftLength };
    weeklyByStaff.set(a.employeeId, m);
  }
  const overrideByKey = new Map(overrides.map((o) => [`${o.employeeId}:${dateKey(o.date)}`, o]));
  const branchById = new Map(branches.map((b) => [b.id, b]));
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const billByRoomId = new Map(utilityBills.map((b) => [b.roomId, b]));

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
    let halfDays = 0;
    let transportTotal = 0;
    for (const d of monthDates) {
      if (d < rangeStart || d > rangeEnd) continue;
      const override = overrideByKey.get(`${s.id}:${dateKey(d)}`) ?? null;
      const actual = resolveForDate(d, weekly, override);
      if (actual.status === "WORKING") {
        rangeWorkDays++;
        if (s.employeeType === "PART_TIME" && actual.shiftLength === "HALF_DAY") halfDays++;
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
      // salary field = full-day rate; half-day shifts ("เข้า 15:00 ถึงปิดร้าน") pay a flat rate instead.
      const fullDays = rangeWorkDays - halfDays;
      basePay = salary * fullDays + HALF_DAY_RATE * halfDays;
    } else {
      basePay = monthlyWorkDays > 0 ? salary * (rangeWorkDays / monthlyWorkDays) : 0;
    }
    const otPay = s.employeeType === "PART_TIME" ? 0 : otDays * OT_RATE_PER_DAY;

    let utilityDeduction = 0;
    let utilityBillEntered = true;
    const room = s.roomId ? roomById.get(s.roomId) : null;
    if (room) {
      const bill = billByRoomId.get(room.id);
      const occupantCount = room.occupants.length;
      if (bill && occupantCount > 0) {
        utilityDeduction = Math.max(0, Number(bill.totalBill) - COMPANY_UTILITY_ALLOWANCE) / occupantCount;
      } else {
        utilityBillEntered = false;
      }
    }

    const totalPay = basePay + otPay + transportTotal - utilityDeduction;

    return {
      id: s.id,
      name: s.name,
      employeeType: s.employeeType,
      salary,
      monthlyWorkDays,
      rangeWorkDays,
      rangeOffDays,
      otDays,
      halfDays,
      basePay: Math.round(basePay * 100) / 100,
      otPay,
      transportTotal,
      utilityDeduction: Math.round(utilityDeduction * 100) / 100,
      utilityBillEntered,
      totalPay: Math.round(totalPay * 100) / 100,
    };
  });

  return NextResponse.json({ start: startStr, end: endStr, otRate: OT_RATE_PER_DAY, rows });
}
