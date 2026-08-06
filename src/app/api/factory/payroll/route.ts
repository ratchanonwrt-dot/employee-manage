import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfMonth } from "@/lib/shiftCoverage";

function parseDate(s: string) {
  return new Date(`${s}T00:00:00.000Z`);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Company covers this much of each outside-factory room's monthly bill;
// the remainder is split evenly among the room's current occupants.
const COMPANY_UTILITY_ALLOWANCE = 500;

export async function GET(req: NextRequest) {
  const staff = await requirePermission("report.factoryPayroll.view");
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

  const [employees, attendance, rooms, bills] = await Promise.all([
    prisma.factoryEmployee.findMany({
      where: { isActive: true },
      select: { id: true, name: true, position: true, salary: true, otHourlyRate: true, roomId: true },
      orderBy: [{ position: "asc" }, { name: "asc" }],
    }),
    prisma.factoryDailyAttendance.findMany({ where: { date: { gte: first, lte: last } } }),
    prisma.factoryRoom.findMany({ include: { occupants: { where: { isActive: true }, select: { id: true } } } }),
    prisma.factoryRoomUtilityBill.findMany({ where: { month } }),
  ]);

  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const billByRoomId = new Map(bills.map((b) => [b.roomId, b]));

  const attendanceByEmployee = new Map<string, typeof attendance>();
  for (const a of attendance) {
    const list = attendanceByEmployee.get(a.employeeId) ?? [];
    list.push(a);
    attendanceByEmployee.set(a.employeeId, list);
  }

  const rows = employees.map((e) => {
    const records = attendanceByEmployee.get(e.id) ?? [];

    // "Paid" days = WORKING or LEAVE (paid leave doesn't deduct pay); OFF does.
    let monthlyWorkDays = 0;
    let monthlyPaidDays = 0;
    for (const r of records) {
      if (r.status === "WORKING") {
        monthlyWorkDays++;
        monthlyPaidDays++;
      } else if (r.status === "LEAVE") {
        monthlyPaidDays++;
      }
    }

    let rangeWorkDays = 0;
    let rangeOffDays = 0;
    let rangePaidDays = 0;
    let paidLeaveDays = 0;
    let otHoursInRange = 0;
    let otAmountInRange = 0;
    let otDays = 0;
    for (const r of records) {
      if (r.date < rangeStart || r.date > rangeEnd) continue;
      if (r.status === "WORKING") {
        rangeWorkDays++;
        rangePaidDays++;
      } else if (r.status === "LEAVE") {
        paidLeaveDays++;
        rangePaidDays++;
      } else if (r.status === "OFF") {
        rangeOffDays++;
      }
      otHoursInRange += Number(r.otHours);
      if (Number(r.otAmount) > 0) {
        otDays++;
        otAmountInRange += Number(r.otAmount);
      }
    }

    const salary = e.salary != null ? Number(e.salary) : 0;
    const basePay = monthlyPaidDays > 0 ? salary * (rangePaidDays / monthlyPaidDays) : 0;
    // OT pay is whatever the manager typed directly (otAmount) — no longer
    // otHours * otHourlyRate. otHours/otHourlyRate stay as descriptive-only fields.
    const otPay = otAmountInRange;

    let utilityDeduction = 0;
    let utilityBillEntered = true;
    const room = e.roomId ? roomById.get(e.roomId) : null;
    if (room && room.location === "OUTSIDE_FACTORY") {
      const bill = billByRoomId.get(room.id);
      const occupantCount = room.occupants.length;
      if (bill && occupantCount > 0) {
        utilityDeduction = Math.max(0, Number(bill.totalBill) - COMPANY_UTILITY_ALLOWANCE) / occupantCount;
      } else {
        utilityBillEntered = false;
      }
    }

    const totalPay = basePay + otPay - utilityDeduction;

    return {
      id: e.id,
      name: e.name,
      position: e.position,
      salary,
      monthlyWorkDays,
      rangeWorkDays,
      rangeOffDays,
      paidLeaveDays,
      otHours: otHoursInRange,
      otDays,
      basePay: Math.round(basePay * 100) / 100,
      otPay: Math.round(otPay * 100) / 100,
      utilityDeduction: Math.round(utilityDeduction * 100) / 100,
      utilityBillEntered,
      totalPay: Math.round(totalPay * 100) / 100,
    };
  });

  return NextResponse.json({ start: startStr, end: endStr, rows });
}
