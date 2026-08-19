// Shared payroll math, extracted so the live-preview routes and the
// close-period route run the exact same calculation — a closed period's
// frozen numbers must always match what was last previewed before closing.
import type { Weekday, ShiftStatus, ShiftLength, EmployeeType, PayrollPeriodType, PayrollAdjustmentType } from "@prisma/client";
import { resolveForDate, dateKey, datesOfMonth, HALF_DAY_RATE } from "@/lib/shiftCoverage";

export const COMPANY_UTILITY_ALLOWANCE = 500;

// FIXED/ROTATING salary is always prorated against a flat 30-day month —
// never the real calendar length (28-31) or the employee's actual scheduled
// workday count — matching standard Thai monthly-salary payroll convention
// (daily rate = salary / 30). Rest/off days are paid same as worked days;
// only an explicit ABSENCE/LEAVE/LATE ledger entry docks pay.
export const STANDARD_MONTH_DAYS = 30;

/** Groups raw adjustment rows (already filtered to the date range being
 * priced) by employeeId into the {otAmount, deductionAmount, ...} shape
 * computeBranchPayrollRows/the factory payroll route expect. Shared because
 * BranchPayrollAdjustment and FactoryPayrollAdjustment have identical shape. */
export function buildAdjustmentMap(rows: { employeeId: string; type: PayrollAdjustmentType; amount: number }[]): AdjustmentMap {
  const map: AdjustmentMap = new Map();
  for (const r of rows) {
    const totals = map.get(r.employeeId) ?? { otAmount: 0, holidayAmount: 0, deductionAmount: 0, otCount: 0, holidayCount: 0, leaveCount: 0 };
    if (r.type === "OT") {
      totals.otAmount += r.amount;
      totals.otCount += 1;
    } else if (r.type === "HOLIDAY") {
      totals.holidayAmount += r.amount;
      totals.holidayCount += 1;
    } else {
      totals.deductionAmount += r.amount;
      if (r.type === "LEAVE") totals.leaveCount += 1;
    }
    map.set(r.employeeId, totals);
  }
  return map;
}

/** OT only ever pays out in the end-of-month period (BRANCH_PERIOD_2) — an OT
 * entry recorded earlier in the month waits until then, and BRANCH_PERIOD_1
 * never pays OT at all. Every other adjustment type (ABSENCE/LEAVE/LATE/ADVANCE)
 * stays scoped to whichever period's date range it actually falls in, same as
 * always. Pass in the WHOLE MONTH's rows — this decides what counts per period. */
export function selectAdjustmentRowsForPeriod<T extends { type: PayrollAdjustmentType; date: Date }>(
  rows: T[],
  opts: { periodType: "BRANCH_PERIOD_1" | "BRANCH_PERIOD_2" | null; rangeStart: Date; rangeEnd: Date; monthStart: Date; monthEnd: Date }
): T[] {
  const { periodType, rangeStart, rangeEnd, monthStart, monthEnd } = opts;
  return rows.filter((r) => {
    if (r.type === "OT") {
      if (periodType === "BRANCH_PERIOD_1") return false;
      if (periodType === "BRANCH_PERIOD_2") return r.date >= monthStart && r.date <= monthEnd;
      return r.date >= rangeStart && r.date <= rangeEnd; // ad-hoc/custom range: unchanged behavior
    }
    return r.date >= rangeStart && r.date <= rangeEnd;
  });
}

/** "YYYY-MM" of the calendar month right after the given one. */
export function nextMonthStr(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 1)); // m is 1-based, so this lands on the 1st of the following month
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export interface PeriodDates {
  periodStart: Date;
  periodEnd: Date;
  payDate: Date;
}

/** Derives the exact (periodStart, periodEnd, payDate) for a period type, per
 * the confirmed pay calendar: branch Period 1 = days 1-15, paid the 20th of
 * the same month; Period 2 = day 16-end, paid the 5th of next month; PT
 * weekly = Mon-Sun, paid the following Monday. */
export function derivePeriodDates(periodType: PayrollPeriodType, opts: { month?: string; weekStart?: string }): PeriodDates {
  if (periodType === "PART_TIME_WEEKLY") {
    if (!opts.weekStart) throw new Error("weekStart required for PART_TIME_WEEKLY");
    const periodStart = new Date(`${opts.weekStart}T00:00:00.000Z`);
    const periodEnd = new Date(periodStart.getTime() + 6 * 86400000);
    const payDate = new Date(periodStart.getTime() + 7 * 86400000); // following Monday
    return { periodStart, periodEnd, payDate };
  }
  if (!opts.month) throw new Error("month required for branch period types");
  const monthDates = datesOfMonth(opts.month);
  if (periodType === "BRANCH_PERIOD_1") {
    const periodStart = monthDates[0];
    const periodEnd = monthDates[14];
    const payDate = new Date(Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth(), 20));
    return { periodStart, periodEnd, payDate };
  }
  // BRANCH_PERIOD_2
  const periodStart = monthDates[15];
  const periodEnd = monthDates[monthDates.length - 1];
  const nextMonth = nextMonthStr(opts.month);
  const [ny, nm] = nextMonth.split("-").map(Number);
  const payDate = new Date(Date.UTC(ny, nm - 1, 5));
  return { periodStart, periodEnd, payDate };
}

export interface PayrollStaffInput {
  id: string;
  name: string;
  employeeType: EmployeeType;
  salary: number;
  roomId: string | null;
  // Optional partial-month employment window — see withinEmployment below.
  hireDate?: Date | null;
  resignDate?: Date | null;
}

/** A day only counts toward a pay period's worked/off tally if it falls within
 * the employee's actual employment window — a day before hireDate or after
 * resignDate never counts even if the weekly pattern says WORKING, since the
 * pattern has no concept of when someone joined or left. Deliberately only
 * applied to the range (numerator) loop, never to the full-month denominator
 * loop — the denominator represents "a normal full month of this pattern,"
 * and clipping it too would overpay: see payrollCalc design notes. */
export function withinEmployment(d: Date, hireDate: Date | null | undefined, resignDate: Date | null | undefined): boolean {
  if (hireDate && d < hireDate) return false;
  if (resignDate && d > resignDate) return false;
  return true;
}

export type WeeklyPatternMap = Map<
  string,
  Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null; shiftLength: ShiftLength }>>
>;
export type OverrideMap = Map<string, { status: ShiftStatus; branchId: string | null; shiftLength: ShiftLength; specialRateAmount?: number | null }>;

/** Pre-aggregated totals from BranchPayrollAdjustment (or the factory
 * equivalent) for one employee, already summed over the period being priced.
 * These are always-additive manual entries a manager records on a dedicated
 * page — completely independent of the schedule/attendance status, so they
 * never affect the work-day ratio, only otPay/totalPay directly. */
export interface AdjustmentTotals {
  otAmount: number;
  holidayAmount: number; // HOLIDAY (ค่าทำงานวันหยุด) — additive like OT, but never deferred to month-end
  deductionAmount: number; // ABSENCE + LEAVE + LATE combined
  otCount: number;
  holidayCount: number;
  leaveCount: number;
}
export type AdjustmentMap = Map<string, AdjustmentTotals>; // employeeId -> totals for this range

export interface BranchLike {
  id: string;
  transportPerTrip: number | null;
}

export interface RoomLike {
  id: string;
  occupantCount: number;
}

export interface BranchPayrollRow {
  id: string;
  name: string;
  employeeType: EmployeeType;
  salary: number;
  monthlyWorkDays: number;
  rangeWorkDays: number;
  rangeOffDays: number;
  paidCalendarDays: number; // calendar days actually employed in range — the real basePay numerator for FIXED/ROTATING (out of STANDARD_MONTH_DAYS)
  otDays: number; // count of OT-type adjustment entries in range (informational; otPay is the actual sum)
  holidayDays: number; // count of HOLIDAY-type adjustment entries in range (informational; holidayPay is the actual sum)
  leaveDays: number; // count of LEAVE-type adjustment entries in range (informational)
  halfDays: number;
  specialDays: number; // PART_TIME days paid a one-off manager-typed rate instead of salary/HALF_DAY_RATE
  basePay: number;
  otPay: number;
  holidayPay: number; // sum of HOLIDAY adjustment amounts in range — additive, paid in whichever period it's dated (unlike OT)
  adjustmentDeduction: number; // sum of ABSENCE + LEAVE + LATE adjustment amounts in range
  transportTotal: number;
  transportActual: number;
  transportAlreadyAdvanced: number;
  transportShortfall: number;
  utilityDeduction: number;
  utilityBillEntered: boolean;
  totalPay: number;
}

/** How transport should be priced for this calculation:
 * - "actual": sum the actually-worked branch's transportPerTrip per day in range (legacy free-range mode) — already true cost, no advance reconciliation applies.
 * - "zero": no transport line at all (BRANCH_PERIOD_1) EXCEPT for a shortfall reconciliation (see below).
 * - "advance": a precomputed next-month estimate per employee, ignoring actual attendance in range (BRANCH_PERIOD_2), PLUS a shortfall reconciliation for this range. */
export type TransportMode = { kind: "actual" } | { kind: "zero" } | { kind: "advance"; amounts: Map<string, number> };

export interface TransportAdvanceRecord {
  amount: number;
  coverStart: Date;
  coverEnd: Date;
}
export type AdvancePaymentMap = Map<string, TransportAdvanceRecord[]>; // employeeId -> records

/** Prorates each advance record's amount evenly across the days it covers, and
 * sums the portion that falls within [rangeStart, rangeEnd] — so a single
 * advance spanning a whole month splits correctly between Period 1 and Period 2
 * instead of being counted as "already paid" in both. */
function advanceAlreadyPaidInRange(records: TransportAdvanceRecord[] | undefined, rangeStart: Date, rangeEnd: Date): number {
  if (!records || records.length === 0) return 0;
  let total = 0;
  for (const rec of records) {
    const totalDays = Math.round((rec.coverEnd.getTime() - rec.coverStart.getTime()) / 86400000) + 1;
    if (totalDays <= 0) continue;
    const perDay = rec.amount / totalDays;
    const overlapStart = rec.coverStart > rangeStart ? rec.coverStart : rangeStart;
    const overlapEnd = rec.coverEnd < rangeEnd ? rec.coverEnd : rangeEnd;
    if (overlapStart > overlapEnd) continue;
    const overlapDays = Math.round((overlapEnd.getTime() - overlapStart.getTime()) / 86400000) + 1;
    total += perDay * overlapDays;
  }
  return total;
}

export interface ComputeBranchPayrollParams {
  monthDates: Date[];
  rangeStart: Date;
  rangeEnd: Date;
  staffList: PayrollStaffInput[];
  weeklyByStaff: WeeklyPatternMap;
  overrideByKey: OverrideMap; // key: `${employeeId}:${dateKey}`
  adjustments: AdjustmentMap; // employeeId -> totals already scoped to [rangeStart, rangeEnd]
  roomById: Map<string, RoomLike>;
  billByRoomId: Map<string, { totalBill: number }>;
  branchById: Map<string, BranchLike>;
  advancePayments: AdvancePaymentMap;
  transportMode: TransportMode;
  applyUtilityDeduction: boolean;
}

export function computeBranchPayrollRows(params: ComputeBranchPayrollParams): BranchPayrollRow[] {
  const {
    monthDates,
    rangeStart,
    rangeEnd,
    staffList,
    weeklyByStaff,
    overrideByKey,
    adjustments,
    roomById,
    billByRoomId,
    branchById,
    advancePayments,
    transportMode,
    applyUtilityDeduction,
  } = params;

  return staffList.map((s) => {
    const weekly = weeklyByStaff.get(s.id) ?? {};

    // Total actual work days across the WHOLE month — informational only
    // (shown to HR as "worked X of Y scheduled days"); no longer the basePay
    // denominator for FIXED/ROTATING, which now always divides by a flat
    // STANDARD_MONTH_DAYS instead (see basePay below).
    let monthlyWorkDays = 0;
    for (const d of monthDates) {
      const override = overrideByKey.get(`${s.id}:${dateKey(d)}`) ?? null;
      if (resolveForDate(d, weekly, override).status === "WORKING") monthlyWorkDays++;
    }

    let rangeWorkDays = 0;
    let rangeOffDays = 0;
    let halfDays = 0;
    let specialDays = 0;
    let specialPayTotal = 0;
    let actualTransportTotal = 0;
    // Calendar days actually employed within this period (clipped by
    // hireDate/resignDate) — the FIXED/ROTATING basePay numerator. Counts
    // every day regardless of WORKING/OFF status, since rest days are paid.
    let paidCalendarDays = 0;
    for (const d of monthDates) {
      if (d < rangeStart || d > rangeEnd) continue;
      if (!withinEmployment(d, s.hireDate, s.resignDate)) continue;
      paidCalendarDays++;
      const override = overrideByKey.get(`${s.id}:${dateKey(d)}`) ?? null;
      const actual = resolveForDate(d, weekly, override);
      if (actual.status === "WORKING") {
        rangeWorkDays++;
        if (s.employeeType === "PART_TIME" && override?.specialRateAmount != null) {
          specialDays++;
          specialPayTotal += Number(override.specialRateAmount);
        } else if (s.employeeType === "PART_TIME" && actual.shiftLength === "HALF_DAY") {
          halfDays++;
        }
        if (s.employeeType === "ROTATING" && actual.branchId) {
          const branch = branchById.get(actual.branchId);
          if (branch?.transportPerTrip != null) actualTransportTotal += Number(branch.transportPerTrip) * 2;
        }
      } else if (actual.status === "OFF") {
        rangeOffDays++;
      }
    }

    const salary = s.salary;
    let basePay: number;
    if (s.employeeType === "PART_TIME") {
      // salary field = full-day rate; half-day shifts pay a flat rate instead;
      // special-rate days (urgent ad hoc call-ins) pay whatever amount the
      // manager typed for that day, replacing both entirely.
      const fullDays = rangeWorkDays - halfDays - specialDays;
      basePay = salary * fullDays + HALF_DAY_RATE * halfDays + specialPayTotal;
    } else {
      basePay = salary * (paidCalendarDays / STANDARD_MONTH_DAYS);
    }
    // OT/absence/leave/late are all manager-recorded adjustments (see the
    // dedicated "OT/ขาด/ลา/สาย" page) — always additive on top of basePay,
    // never affecting the work-day ratio above.
    const adj = adjustments.get(s.id);
    const otPay = adj?.otAmount ?? 0;
    const holidayPay = adj?.holidayAmount ?? 0;
    const adjustmentDeduction = adj?.deductionAmount ?? 0;
    const otDays = adj?.otCount ?? 0;
    const holidayDays = adj?.holidayCount ?? 0;
    const leaveDays = adj?.leaveCount ?? 0;

    // "actual" mode already pays the true cost for this range, so no advance
    // reconciliation applies there. "zero"/"advance" modes only ever pay part
    // (or none) of the true cost directly, so top them up with whatever's left
    // after netting out any advance already recorded for these dates.
    const alreadyAdvanced = s.employeeType === "ROTATING" ? advanceAlreadyPaidInRange(advancePayments.get(s.id), rangeStart, rangeEnd) : 0;
    const transportShortfall = transportMode.kind === "actual" ? 0 : Math.max(0, actualTransportTotal - alreadyAdvanced);

    const baseTransportTotal = transportMode.kind === "actual" ? actualTransportTotal : transportMode.kind === "advance" ? (transportMode.amounts.get(s.id) ?? 0) : 0;
    const transportTotal = baseTransportTotal + transportShortfall;

    let utilityDeduction = 0;
    let utilityBillEntered = true;
    if (applyUtilityDeduction) {
      const room = s.roomId ? roomById.get(s.roomId) : null;
      if (room) {
        const bill = billByRoomId.get(room.id);
        const occupantCount = room.occupantCount;
        if (bill && occupantCount > 0) {
          utilityDeduction = Math.max(0, Number(bill.totalBill) - COMPANY_UTILITY_ALLOWANCE) / occupantCount;
        } else {
          utilityBillEntered = false;
        }
      }
    }

    const totalPay = basePay + otPay + holidayPay + transportTotal - utilityDeduction - adjustmentDeduction;

    return {
      id: s.id,
      name: s.name,
      employeeType: s.employeeType,
      salary,
      monthlyWorkDays,
      rangeWorkDays,
      rangeOffDays,
      paidCalendarDays,
      otDays,
      holidayDays,
      leaveDays,
      halfDays,
      specialDays,
      basePay: Math.round(basePay * 100) / 100,
      otPay,
      holidayPay,
      adjustmentDeduction: Math.round(adjustmentDeduction * 100) / 100,
      transportTotal: Math.round(transportTotal * 100) / 100,
      transportActual: Math.round(actualTransportTotal * 100) / 100,
      transportAlreadyAdvanced: Math.round(alreadyAdvanced * 100) / 100,
      transportShortfall: Math.round(transportShortfall * 100) / 100,
      utilityDeduction: Math.round(utilityDeduction * 100) / 100,
      utilityBillEntered,
      totalPay: Math.round(totalPay * 100) / 100,
    };
  });
}

export interface EstimateTransportAdvanceParams {
  targetMonthDates: Date[]; // datesOfMonth(upcoming "YYYY-MM")
  staffList: PayrollStaffInput[]; // only ROTATING rows matter, but harmless to pass all
  weeklyByStaff: WeeklyPatternMap; // CURRENT weekly pattern — the future month has no overrides yet
  branchById: Map<string, BranchLike>;
}

/** Projects each ROTATING employee's current weekly pattern across a future month's
 * calendar to estimate next month's transport cost — a one-shot estimate, never
 * reconciled later against what actually happens that month. */
export function estimateTransportAdvance(params: EstimateTransportAdvanceParams): Map<string, number> {
  const { targetMonthDates, staffList, weeklyByStaff, branchById } = params;
  const result = new Map<string, number>();
  for (const s of staffList) {
    if (s.employeeType !== "ROTATING") continue;
    const weekly = weeklyByStaff.get(s.id) ?? {};
    let total = 0;
    for (const d of targetMonthDates) {
      const resolved = resolveForDate(d, weekly, null);
      if (resolved.status !== "WORKING" || !resolved.branchId) continue;
      const branch = branchById.get(resolved.branchId);
      if (branch?.transportPerTrip != null) total += Number(branch.transportPerTrip) * 2;
    }
    if (total > 0) result.set(s.id, Math.round(total * 100) / 100);
  }
  return result;
}

export interface PtPayrollRow {
  id: string;
  name: string;
  salary: number;
  rangeWorkDays: number;
  halfDays: number;
  specialDays: number;
  basePay: number;
  totalPay: number;
}

export interface ComputePtWeeklyParams {
  weekDates: Date[]; // exactly 7 dates, Mon..Sun — may cross a calendar-month boundary
  staffList: PayrollStaffInput[]; // PART_TIME only
  weeklyByStaff: WeeklyPatternMap;
  overrideByKey: OverrideMap;
}

/** Same PT math as computeBranchPayrollRows' PART_TIME branch (salary*fullDays +
 * HALF_DAY_RATE*halfDays, no monthlyWorkDays denominator, no OT) but looped over
 * an arbitrary 7-date week instead of a calendar month, so a week spanning two
 * months works with no special-casing. */
export function computePtWeeklyPayrollRows(params: ComputePtWeeklyParams): PtPayrollRow[] {
  const { weekDates, staffList, weeklyByStaff, overrideByKey } = params;
  return staffList.map((s) => {
    const weekly = weeklyByStaff.get(s.id) ?? {};
    let rangeWorkDays = 0;
    let halfDays = 0;
    let specialDays = 0;
    let specialPayTotal = 0;
    for (const d of weekDates) {
      if (!withinEmployment(d, s.hireDate, s.resignDate)) continue;
      const override = overrideByKey.get(`${s.id}:${dateKey(d)}`) ?? null;
      const actual = resolveForDate(d, weekly, override);
      if (actual.status === "WORKING") {
        rangeWorkDays++;
        if (override?.specialRateAmount != null) {
          specialDays++;
          specialPayTotal += Number(override.specialRateAmount);
        } else if (actual.shiftLength === "HALF_DAY") {
          halfDays++;
        }
      }
    }
    const fullDays = rangeWorkDays - halfDays - specialDays;
    const basePay = s.salary * fullDays + HALF_DAY_RATE * halfDays + specialPayTotal;
    return {
      id: s.id,
      name: s.name,
      salary: s.salary,
      rangeWorkDays,
      halfDays,
      specialDays,
      basePay: Math.round(basePay * 100) / 100,
      totalPay: Math.round(basePay * 100) / 100,
    };
  });
}
