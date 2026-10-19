import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfMonth, OT_RATE_PER_DAY } from "@/lib/shiftCoverage";
import {
  computeBranchPayrollRows,
  buildUtilityShares,
  buildAdjustmentMap,
  selectAdjustmentRowsForPeriod,
  fieldValueAsOfRangeEnd,
  hideResignedZeroPay,
  type WeeklyPatternMap,
  type OverrideMap,
  type AdjustmentMap,
} from "@/lib/payrollCalc";
import { loadPostRangeChangeLogs } from "@/lib/salaryAsOf";
import { loadPeriod1SocialSecurity, loadAutoSocialSecurity } from "@/lib/socialSecurityPeriod1";
import { loadTaxOverrides, loadPeriod1Withholding } from "@/lib/monthlyTaxOverride";
import type { Weekday, ShiftStatus, ShiftLength } from "@prisma/client";

function parseDate(s: string) {
  return new Date(`${s}T00:00:00.000Z`);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(req: NextRequest) {
  const staff = await requirePermission("report.payroll.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const periodTypeParam = req.nextUrl.searchParams.get("periodType");

  let rangeStart: Date, rangeEnd: Date, startStr: string, endStr: string, month: string;
  let periodType: "BRANCH_PERIOD_1" | "BRANCH_PERIOD_2" | null = null;

  if (periodTypeParam) {
    if (periodTypeParam !== "BRANCH_PERIOD_1" && periodTypeParam !== "BRANCH_PERIOD_2") {
      return NextResponse.json({ error: "periodType ไม่ถูกต้อง" }, { status: 400 });
    }
    periodType = periodTypeParam;
    month = req.nextUrl.searchParams.get("month") ?? "";
    if (!MONTH_RE.test(month)) return NextResponse.json({ error: "กรุณาระบุเดือน (YYYY-MM)" }, { status: 400 });
    const monthDatesForRange = datesOfMonth(month);
    if (periodType === "BRANCH_PERIOD_1") {
      rangeStart = monthDatesForRange[0];
      rangeEnd = monthDatesForRange[14]; // day 15
    } else {
      rangeStart = monthDatesForRange[15]; // day 16
      rangeEnd = monthDatesForRange[monthDatesForRange.length - 1];
    }
    startStr = rangeStart.toISOString().slice(0, 10);
    endStr = rangeEnd.toISOString().slice(0, 10);
  } else {
    const s = req.nextUrl.searchParams.get("start");
    const e = req.nextUrl.searchParams.get("end");
    if (!s || !e || !DATE_RE.test(s) || !DATE_RE.test(e)) {
      return NextResponse.json({ error: "กรุณาระบุวันที่เริ่ม-สิ้นสุด (YYYY-MM-DD)" }, { status: 400 });
    }
    if (s.slice(0, 7) !== e.slice(0, 7)) {
      return NextResponse.json({ error: "ช่วงวันที่ต้องอยู่ในเดือนเดียวกัน" }, { status: 400 });
    }
    rangeStart = parseDate(s);
    rangeEnd = parseDate(e);
    if (rangeStart > rangeEnd) {
      return NextResponse.json({ error: "วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด" }, { status: 400 });
    }
    startStr = s;
    endStr = e;
    month = s.slice(0, 7);
  }

  // A closed period always wins — never recompute live once it's locked.
  if (periodType) {
    const existingRun = await prisma.payrollRun.findUnique({
      where: { periodType_periodStart: { periodType, periodStart: rangeStart } },
      include: {
        // paymentChannel isn't frozen on the line (it's "how to pay", not part
        // of the amount) — read the employee's CURRENT choice even for a
        // closed run, so the transfer summary always matches who to pay today.
        lines: { include: { employee: { select: { paymentChannel: true, resignDate: true } } } },
        closedByUser: { select: { name: true } },
      },
    });
    if (existingRun) {
      const closedRows = existingRun.lines.map((l) => ({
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
        utilityBillEntered: true,
        socialSecurityDeduction: Number(l.socialSecurityDeduction),
        socialSecurityWage: l.socialSecurityWage != null ? Number(l.socialSecurityWage) : null,
        withholdingTax: Number(l.withholdingTax),
        totalPay: Number(l.totalPay),
        paymentChannel: l.employee.paymentChannel,
      }));
      const resignDateById = new Map(existingRun.lines.map((l) => [l.employeeId, l.employee.resignDate]));
      return NextResponse.json({
        start: startStr,
        end: endStr,
        otRate: Number(existingRun.otRate),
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

  const [staffList, assignments, overrides, rooms, utilityBills, adjustmentRows] = await Promise.all([
    // PART_TIME never appears here — paid only via the dedicated PT weekly payroll.
    prisma.employee.findMany({
      where: { isActive: true, employeeType: { not: "PART_TIME" } },
      select: {
        id: true,
        name: true,
        employeeType: true,
        salary: true,
        roomId: true,
        hireDate: true,
        resignDate: true,
        isDailyRate: true,
        dailyRateAmount: true,
        socialSecurityEnabled: true,
        socialSecurityByWorkedDays: true,
        socialSecurityAmountPeriod1: true,
        socialSecurityAmountPeriod2: true,
        withholdingTaxEnabled: true,
        paymentChannel: true,
      },
      orderBy: [{ employeeType: "asc" }, { name: "asc" }],
    }),
    prisma.weeklyShiftAssignment.findMany(),
    prisma.dailyShiftOverride.findMany({ where: { date: { gte: first, lte: last } } }),
    prisma.staffRoom.findMany({ include: { occupants: { where: { isActive: true }, select: { id: true } } } }),
    prisma.staffRoomUtilityBill.findMany({ where: { month } }),
    // Whole month — OT only pays out in BRANCH_PERIOD_2 regardless of which
    // half of the month it was recorded in, so this can't be range-scoped
    // to just this period; selectAdjustmentRowsForPeriod below sorts it out.
    prisma.branchPayrollAdjustment.findMany({ where: { date: { gte: first, lte: last } } }),
  ]);

  const weeklyByStaff: WeeklyPatternMap = new Map();
  for (const a of assignments) {
    const m = weeklyByStaff.get(a.employeeId) ?? {};
    m[a.day as Weekday] = { status: a.status as ShiftStatus, branchId: a.branchId, shiftLength: a.shiftLength as ShiftLength };
    weeklyByStaff.set(a.employeeId, m);
  }
  const overrideByKey: OverrideMap = new Map(
    overrides.map((o) => [
      `${o.employeeId}:${o.date.toISOString().slice(0, 10)}`,
      { status: o.status, branchId: o.branchId, shiftLength: o.shiftLength, specialRateAmount: o.specialRateAmount != null ? Number(o.specialRateAmount) : null },
    ])
  );
  const relevantAdjustmentRows = selectAdjustmentRowsForPeriod(adjustmentRows, {
    periodType,
    rangeStart,
    rangeEnd,
    monthStart: first,
    monthEnd: last,
  });
  const adjustments: AdjustmentMap = buildAdjustmentMap(relevantAdjustmentRows.map((a) => ({ employeeId: a.employeeId, type: a.type, amount: Number(a.amount) })));
  const utilityShares = buildUtilityShares(
    rooms.map((r) => ({ id: r.id, occupantIds: r.occupants.map((o) => o.id), chargeable: true })),
    utilityBills.map((b) => ({ roomId: b.roomId, totalBill: Number(b.totalBill), occupantIds: b.occupantIds }))
  );
  // A raise typed after this range already ended must not bounce its pay —
  // use each employee's salary/daily-rate as it stood at the range's end.
  const postRangeLogs = await loadPostRangeChangeLogs("branch", rangeEnd);
  const salaryAsOf = fieldValueAsOfRangeEnd(postRangeLogs, rangeEnd, "salary");
  const dailyRateAsOf = fieldValueAsOfRangeEnd(postRangeLogs, rangeEnd, "dailyRateAmount");
  const staffInputs = staffList.map((s) => ({
    id: s.id,
    name: s.name,
    employeeType: s.employeeType,
    salary: salaryAsOf.has(s.id) ? (salaryAsOf.get(s.id) ?? 0) : s.salary != null ? Number(s.salary) : 0,
    roomId: s.roomId,
    hireDate: s.hireDate,
    resignDate: s.resignDate,
    isDailyRate: s.isDailyRate,
    dailyRateAmount: dailyRateAsOf.has(s.id) ? dailyRateAsOf.get(s.id)! : s.dailyRateAmount != null ? Number(s.dailyRateAmount) : null,
    socialSecurityEnabled: s.socialSecurityEnabled,
    socialSecurityByWorkedDays: s.socialSecurityByWorkedDays,
    socialSecurityAmountPeriod1: s.socialSecurityAmountPeriod1 != null ? Number(s.socialSecurityAmountPeriod1) : null,
    socialSecurityAmountPeriod2: s.socialSecurityAmountPeriod2 != null ? Number(s.socialSecurityAmountPeriod2) : null,
    withholdingTaxEnabled: s.withholdingTaxEnabled,
    paymentChannel: s.paymentChannel,
  }));

  const applyUtilityDeduction = periodType === "BRANCH_PERIOD_2" || periodType === null;
  const rows = computeBranchPayrollRows({
    monthDates,
    rangeStart,
    rangeEnd,
    staffList: staffInputs,
    weeklyByStaff,
    overrideByKey,
    adjustments,
    utilityShares,
    applyUtilityDeduction,
    socialSecurityPeriod1ById: applyUtilityDeduction ? await loadPeriod1SocialSecurity("branch", month) : undefined,
    taxOverrideById: await loadTaxOverrides("branch", month),
    withholdingPeriod1ById: applyUtilityDeduction ? await loadPeriod1Withholding("branch", month) : undefined,
    autoSocialSecurity: await loadAutoSocialSecurity("branch", month, adjustmentRows),
  });
  const resignDateById = new Map(staffInputs.map((s) => [s.id, s.resignDate]));

  return NextResponse.json({
    start: startStr,
    end: endStr,
    otRate: OT_RATE_PER_DAY,
    periodType,
    closed: false,
    rows: hideResignedZeroPay(rows, resignDateById),
  });
}
