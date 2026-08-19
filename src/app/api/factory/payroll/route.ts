import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfMonth } from "@/lib/shiftCoverage";
import { buildAdjustmentMap, withinEmployment, STANDARD_MONTH_DAYS, selectAdjustmentRowsForPeriod, computeStatutoryDeductions } from "@/lib/payrollCalc";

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
  // Both the utility bill and OT are once-a-month charges — utility is only
  // deducted, and OT only paid, when this query covers the second half of the
  // month (16 onward), matching branch payroll's Period 1 (1-15, paid the
  // 20th, where only ADVANCE/ABSENCE/LEAVE/LATE apply) vs Period 2 (16-end,
  // where OT pays out for the WHOLE month at once). A "1-15"/"1-7" query never
  // includes utility or OT, so neither is double-counted across the two
  // half-month payroll runs.
  const sixteenth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 16));
  const isSecondHalf = rangeEnd >= sixteenth;
  const applyUtilityDeduction = isSecondHalf;
  const syntheticPeriodType = isSecondHalf ? "BRANCH_PERIOD_2" : "BRANCH_PERIOD_1";

  const [employees, attendance, rooms, bills, adjustmentRows] = await Promise.all([
    prisma.factoryEmployee.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        position: true,
        salary: true,
        otHourlyRate: true,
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
    // Whole month — OT only pays out when this query is "period 2" and then
    // sums OT for the entire month regardless of which half it was recorded
    // in; selectAdjustmentRowsForPeriod below sorts out what actually counts.
    prisma.factoryPayrollAdjustment.findMany({ where: { date: { gte: first, lte: last } } }),
  ]);

  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const billByRoomId = new Map(bills.map((b) => [b.roomId, b]));
  const relevantAdjustmentRows = selectAdjustmentRowsForPeriod(adjustmentRows, {
    periodType: syntheticPeriodType,
    rangeStart,
    rangeEnd,
    monthStart: first,
    monthEnd: last,
  });
  const adjustments = buildAdjustmentMap(relevantAdjustmentRows.map((a) => ({ employeeId: a.employeeId, type: a.type, amount: Number(a.amount) })));

  const attendanceByEmployee = new Map<string, typeof attendance>();
  for (const a of attendance) {
    const list = attendanceByEmployee.get(a.employeeId) ?? [];
    list.push(a);
    attendanceByEmployee.set(a.employeeId, list);
  }

  const rows = employees.map((e) => {
    const records = attendanceByEmployee.get(e.id) ?? [];

    // Informational only (shown to HR as "logged X of Y days in Aug"); basePay
    // no longer depends on daily attendance being marked at all — see below.
    let monthlyWorkDays = 0;
    for (const r of records) {
      if (r.status === "WORKING") monthlyWorkDays++;
    }

    let rangeWorkDays = 0;
    let rangeOffDays = 0;
    let otHoursInRange = 0;
    for (const r of records) {
      if (r.date < rangeStart || r.date > rangeEnd) continue;
      if (!withinEmployment(r.date, e.hireDate, e.resignDate)) continue;
      if (r.status === "WORKING") {
        rangeWorkDays++;
      } else if (r.status === "OFF") {
        rangeOffDays++;
      }
      otHoursInRange += Number(r.otHours);
    }

    // OT/absence/leave/late are manager-recorded on the dedicated adjustment
    // ledger — always additive on top of basePay, never affecting the ratio above.
    const adj = adjustments.get(e.id);
    const otPay = adj?.otAmount ?? 0;
    const holidayPay = adj?.holidayAmount ?? 0;
    const transportPay = adj?.transportPay ?? 0;
    const otherIncomeAmount = adj?.otherIncomeAmount ?? 0;
    const adjustmentDeduction = adj?.deductionAmount ?? 0;
    const otDays = adj?.otCount ?? 0;
    const holidayDays = adj?.holidayCount ?? 0;
    const leaveDays = adj?.leaveCount ?? 0;

    // Everyone is assumed employed the full month by default — basePay is
    // calendar days actually employed in this range (clipped by hireDate/
    // resignDate) over a flat 30-day month, same as branch payroll. Nobody
    // needs to mark daily attendance just to get paid; ABSENCE/LEAVE entries
    // on the adjustment ledger are how a manager docks pay for time off
    // beyond the normal allowance.
    let paidCalendarDays = 0;
    for (const d of monthDates) {
      if (d < rangeStart || d > rangeEnd) continue;
      if (!withinEmployment(d, e.hireDate, e.resignDate)) continue;
      paidCalendarDays++;
    }

    const salary = e.salary != null ? Number(e.salary) : 0;
    const basePay = salary * (paidCalendarDays / STANDARD_MONTH_DAYS);

    let utilityDeduction = 0;
    let utilityBillEntered = true;
    if (applyUtilityDeduction) {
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
    }

    const netBeforeWithholding = basePay + otPay + holidayPay + transportPay + otherIncomeAmount - adjustmentDeduction;
    const { socialSecurityDeduction, withholdingTax } = computeStatutoryDeductions(
      netBeforeWithholding,
      {
        socialSecurityEnabled: e.socialSecurityEnabled,
        socialSecurityAmountPeriod1: e.socialSecurityAmountPeriod1 != null ? Number(e.socialSecurityAmountPeriod1) : null,
        socialSecurityAmountPeriod2: e.socialSecurityAmountPeriod2 != null ? Number(e.socialSecurityAmountPeriod2) : null,
        withholdingTaxEnabled: e.withholdingTaxEnabled,
      },
      isSecondHalf
    );

    const totalPay = basePay + otPay + holidayPay + transportPay + otherIncomeAmount - utilityDeduction - adjustmentDeduction - socialSecurityDeduction - withholdingTax;

    return {
      id: e.id,
      name: e.name,
      position: e.position,
      salary,
      monthlyWorkDays,
      rangeWorkDays,
      rangeOffDays,
      paidCalendarDays,
      leaveDays,
      otHours: otHoursInRange,
      otDays,
      holidayDays,
      basePay: Math.round(basePay * 100) / 100,
      otPay: Math.round(otPay * 100) / 100,
      holidayPay: Math.round(holidayPay * 100) / 100,
      transportPay: Math.round(transportPay * 100) / 100,
      otherIncomeAmount: Math.round(otherIncomeAmount * 100) / 100,
      adjustmentDeduction: Math.round(adjustmentDeduction * 100) / 100,
      utilityDeduction: Math.round(utilityDeduction * 100) / 100,
      utilityBillEntered,
      socialSecurityDeduction,
      withholdingTax,
      totalPay: Math.round(totalPay * 100) / 100,
    };
  });

  return NextResponse.json({ start: startStr, end: endStr, rows });
}
