import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfMonth } from "@/lib/shiftCoverage";
import {
  buildAdjustmentMap,
  selectAdjustmentRowsForPeriod,
  computeFactoryPayrollRows,
  buildUtilityShares,
  fieldValueAsOfRangeEnd,
  hideResignedZeroPay,
  type FactoryAttendanceRecord,
} from "@/lib/payrollCalc";
import { loadPostRangeChangeLogs } from "@/lib/salaryAsOf";
import { loadPeriod1SocialSecurity, loadAutoSocialSecurity } from "@/lib/socialSecurityPeriod1";
import { loadTaxOverrides, loadPeriod1Withholding } from "@/lib/monthlyTaxOverride";
import { loadRunAdvances } from "@/lib/payslipData";

function parseDate(s: string) {
  return new Date(`${s}T00:00:00.000Z`);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(req: NextRequest) {
  const staff = await requirePermission("report.factoryPayroll.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const periodTypeParam = req.nextUrl.searchParams.get("periodType");

  let rangeStart: Date, rangeEnd: Date, startStr: string, endStr: string, month: string;
  let periodType: "FACTORY_PERIOD_1" | "FACTORY_PERIOD_2" | null = null;

  if (periodTypeParam) {
    if (periodTypeParam !== "FACTORY_PERIOD_1" && periodTypeParam !== "FACTORY_PERIOD_2") {
      return NextResponse.json({ error: "periodType ไม่ถูกต้อง" }, { status: 400 });
    }
    periodType = periodTypeParam;
    month = req.nextUrl.searchParams.get("month") ?? "";
    if (!MONTH_RE.test(month)) return NextResponse.json({ error: "กรุณาระบุเดือน (YYYY-MM)" }, { status: 400 });
    const monthDatesForRange = datesOfMonth(month);
    if (periodType === "FACTORY_PERIOD_1") {
      rangeStart = monthDatesForRange[0];
      rangeEnd = monthDatesForRange[14];
    } else {
      rangeStart = monthDatesForRange[15];
      rangeEnd = monthDatesForRange[monthDatesForRange.length - 1];
    }
    startStr = rangeStart.toISOString().slice(0, 10);
    endStr = rangeEnd.toISOString().slice(0, 10);
  } else {
    const startParam = req.nextUrl.searchParams.get("start");
    const endParam = req.nextUrl.searchParams.get("end");
    if (!startParam || !endParam || !DATE_RE.test(startParam) || !DATE_RE.test(endParam)) {
      return NextResponse.json({ error: "กรุณาระบุวันที่เริ่ม-สิ้นสุด (YYYY-MM-DD)" }, { status: 400 });
    }
    if (startParam.slice(0, 7) !== endParam.slice(0, 7)) {
      return NextResponse.json({ error: "ช่วงวันที่ต้องอยู่ในเดือนเดียวกัน" }, { status: 400 });
    }
    rangeStart = parseDate(startParam);
    rangeEnd = parseDate(endParam);
    if (rangeStart > rangeEnd) {
      return NextResponse.json({ error: "วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด" }, { status: 400 });
    }
    startStr = startParam;
    endStr = endParam;
    month = startParam.slice(0, 7);
  }

  // A closed period always wins — never recompute live once it's locked.
  if (periodType) {
    const existingRun = await prisma.payrollRun.findUnique({
      where: { periodType_periodStart: { periodType, periodStart: rangeStart } },
      include: {
        // paymentChannel isn't frozen on the line — read the employee's
        // CURRENT choice even for a closed run, same reasoning as branch.
        factoryLines: { include: { employee: { select: { paymentChannel: true, resignDate: true } } } },
        closedByUser: { select: { name: true } },
      },
    });
    if (existingRun) {
      const advances = await loadRunAdvances(existingRun);
      const closedRows = existingRun.factoryLines.map((l) => ({
        id: l.employeeId,
        name: l.employeeName,
        position: null,
        salary: Number(l.salary),
        monthlyWorkDays: 0,
        rangeWorkDays: l.rangeWorkDays,
        rangeOffDays: 0,
        paidCalendarDays: Number(l.paidCalendarDays),
        leaveDays: 0,
        otHours: Number(l.otHours),
        otDays: 0,
        holidayDays: 0,
        basePay: Number(l.basePay),
        otPay: Number(l.otPay),
        holidayPay: Number(l.holidayPay),
        transportPay: Number(l.transportPay),
        otherIncomeAmount: Number(l.otherIncomeAmount),
        adjustmentDeduction: Number(l.adjustmentDeduction),
        advanceAmount: advances.get(l.employeeId) ?? 0,
        utilityDeduction: Number(l.utilityDeduction),
        utilityBillEntered: true,
        socialSecurityDeduction: Number(l.socialSecurityDeduction),
        socialSecurityWage: l.socialSecurityWage != null ? Number(l.socialSecurityWage) : null,
        withholdingTax: Number(l.withholdingTax),
        totalPay: Number(l.totalPay),
        paymentChannel: l.employee.paymentChannel,
      }));
      const resignDateById = new Map(existingRun.factoryLines.map((l) => [l.employeeId, l.employee.resignDate]));
      return NextResponse.json({
        start: startStr,
        end: endStr,
        periodType,
        closed: true,
        payrollRunId: existingRun.id,
        closedAt: existingRun.closedAt,
        closedByName: existingRun.closedByUser.name,
        rows: hideResignedZeroPay(closedRows, resignDateById),
      });
    }
  }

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
  const isSecondHalf = periodType ? periodType === "FACTORY_PERIOD_2" : rangeEnd >= sixteenth;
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
        paymentChannel: true,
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

  const utilityShares = buildUtilityShares(
    rooms.map((r) => ({ id: r.id, occupantIds: r.occupants.map((o) => o.id), chargeable: r.location === "OUTSIDE_FACTORY" })),
    bills.map((b) => ({ roomId: b.roomId, totalBill: Number(b.totalBill), occupantIds: b.occupantIds }))
  );
  const relevantAdjustmentRows = selectAdjustmentRowsForPeriod(adjustmentRows, {
    periodType: syntheticPeriodType,
    rangeStart,
    rangeEnd,
    monthStart: first,
    monthEnd: last,
  });
  const adjustments = buildAdjustmentMap(relevantAdjustmentRows.map((a) => ({ employeeId: a.employeeId, type: a.type, amount: Number(a.amount) })));

  const attendanceByEmployee = new Map<string, FactoryAttendanceRecord[]>();
  for (const a of attendance) {
    const list = attendanceByEmployee.get(a.employeeId) ?? [];
    list.push({ date: a.date, status: a.status, otHours: Number(a.otHours) });
    attendanceByEmployee.set(a.employeeId, list);
  }

  // A raise typed after this range already ended must not bounce its pay.
  const postRangeLogs = await loadPostRangeChangeLogs("factory", rangeEnd);
  const salaryAsOf = fieldValueAsOfRangeEnd(postRangeLogs, rangeEnd, "salary");

  // Same gate the close route enforces (see POST /api/factory/periods) —
  // surfaced here too so the payroll page can show a "รอ Approve" status up
  // front instead of only failing once someone actually clicks close.
  const unapprovedAdjustmentCount = await prisma.factoryPayrollAdjustment.count({
    where: { date: { gte: rangeStart, lte: rangeEnd }, approvedAt: null },
  });

  const rows = computeFactoryPayrollRows({
    monthDates,
    rangeStart,
    rangeEnd,
    employees: employees.map((e) => ({
      id: e.id,
      name: e.name,
      position: e.position,
      salary: salaryAsOf.has(e.id) ? (salaryAsOf.get(e.id) ?? 0) : e.salary != null ? Number(e.salary) : 0,
      roomId: e.roomId,
      hireDate: e.hireDate,
      resignDate: e.resignDate,
      socialSecurityEnabled: e.socialSecurityEnabled,
      socialSecurityAmountPeriod1: e.socialSecurityAmountPeriod1 != null ? Number(e.socialSecurityAmountPeriod1) : null,
      socialSecurityAmountPeriod2: e.socialSecurityAmountPeriod2 != null ? Number(e.socialSecurityAmountPeriod2) : null,
      withholdingTaxEnabled: e.withholdingTaxEnabled,
      paymentChannel: e.paymentChannel,
    })),
    attendanceByEmployee,
    adjustments,
    utilityShares,
    applyUtilityDeduction,
    isSecondHalf,
    socialSecurityPeriod1ById: isSecondHalf ? await loadPeriod1SocialSecurity("factory", month) : undefined,
    taxOverrideById: await loadTaxOverrides("factory", month),
    withholdingPeriod1ById: isSecondHalf ? await loadPeriod1Withholding("factory", month) : undefined,
    autoSocialSecurity: await loadAutoSocialSecurity("factory", month, adjustmentRows),
  });

  const resignDateById = new Map(employees.map((e) => [e.id, e.resignDate]));

  return NextResponse.json({
    start: startStr,
    end: endStr,
    periodType,
    closed: false,
    unapprovedAdjustmentCount,
    rows: hideResignedZeroPay(rows, resignDateById),
  });
}
