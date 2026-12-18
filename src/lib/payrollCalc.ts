// Shared payroll math, extracted so the live-preview routes and the
// close-period route run the exact same calculation — a closed period's
// frozen numbers must always match what was last previewed before closing.
import type { Weekday, ShiftStatus, ShiftLength, EmployeeType, PayrollPeriodType, PayrollAdjustmentType, PaymentChannel } from "@prisma/client";
import { resolveForDate, dateKey, datesOfMonth, HALF_DAY_RATE } from "@/lib/shiftCoverage";

export const COMPANY_UTILITY_ALLOWANCE = 500;

// FIXED/ROTATING salary is always prorated against a flat 30-day month —
// never the real calendar length (28-31) or the employee's actual scheduled
// workday count — matching standard Thai monthly-salary payroll convention
// (daily rate = salary / 30). Rest/off days are paid same as worked days;
// only an explicit ABSENCE/LEAVE/LATE ledger entry docks pay.
export const STANDARD_MONTH_DAYS = 30;

// Legal ceiling on an employee's own social security contribution: 5% of the
// ฿17,500 wage cap = ฿875 per calendar MONTH. Branch/factory split the monthly
// amount across two pay periods as two hand-typed figures, so the cap has to
// be enforced on the two combined — Period 2 only gets whatever room Period 1
// left. PT (one deduction a month) and Office (monthly) are capped directly.
export const SOCIAL_SECURITY_MONTHLY_CAP = 875;

// ประกันสังคมอัตโนมัติ — ตั้งแต่เดือนนี้เป็นต้นไป ระบบคิดเงินสมทบเองจาก "ค่าจ้างที่ได้รับจริง"
// แทนตัวเลขที่ HR พิมพ์เองต่องวด. สาขา/โรงงานแบ่งหัก 2 งวด: งวด 1 หัก 5% ของค่าจ้างงวด 1
// (เพดานครึ่งหนึ่ง 8,750 → สูงสุด 438), งวด 2 หักส่วนที่เหลือให้ทั้งเดือนรวมเป็น 5% ของค่าจ้างทั้งเดือน
// (ออฟฟิสมีรอบเดียว หักทั้งก้อน). ฐานทั้งเดือนไม่เกินเพดาน 17,500 (= 875) และไม่ต่ำกว่า 1,650 ตามประกาศ สปส.
// ลาโดยไม่รับค่าจ้างจนค่าจ้างต่ำกว่าเพดาน → คิด 5% จากยอดที่ได้รับจริง; ยังเกินเพดาน → 875 เท่าเดิม.
// เดือนก่อนหน้านี้ (ก.ย. 2569 ลงไป) ยังใช้ตัวเลขที่ HR ตั้งไว้เหมือนเดิม ไม่ย้อนแก้รอบที่ปิดไปแล้ว.
// ตั้งแต่งวดสิ้นสุด 16 ธ.ค. 2569 ใช้ข้อยกเว้นขั้นต่ำต่องวดด้านล่างก่อนคืนยอดหัก.
export const AUTO_SOCIAL_SECURITY_FROM_MONTH = "2026-10";
export const SOCIAL_SECURITY_RATE = 0.05;
export const SOCIAL_SECURITY_WAGE_CAP = 17_500;
export const SOCIAL_SECURITY_WAGE_FLOOR = 1_650;

export const SOCIAL_SECURITY_PERIOD_MINIMUM_FROM = "2026-12-16";
export const SOCIAL_SECURITY_PERIOD_MINIMUM = 83;

/** ใช้ขั้นต่ำต่องวดตามที่เจ้าของระบบอนุมัติ โดยไม่ย้อนเปลี่ยนสูตรงวดเก่า
 * และไม่หักเกินเพดานที่เหลือหลังงวดก่อนหักจริงแล้ว. */
function periodSocialSecurityMinimum(
  periodEnd: Date,
  wageThisPeriod: number,
  deduction: number,
  alreadyThisMonth = 0
): number {
  if (dateKey(periodEnd) < SOCIAL_SECURITY_PERIOD_MINIMUM_FROM || wageThisPeriod <= 0 || wageThisPeriod >= SOCIAL_SECURITY_WAGE_FLOOR) {
    return deduction;
  }
  return Math.min(SOCIAL_SECURITY_PERIOD_MINIMUM, Math.max(0, SOCIAL_SECURITY_MONTHLY_CAP - alreadyThisMonth));
}

/** True when `month` ("YYYY-MM") uses automatic social security. */
export function usesAutoSocialSecurity(month: string): boolean {
  return month.slice(0, 7) >= AUTO_SOCIAL_SECURITY_FROM_MONTH;
}

/** เงินสมทบของเดือนจากค่าจ้างที่ได้รับจริง — ไม่มีค่าจ้างเลย = ไม่หัก. */
export function socialSecurityForWage(wage: number): number {
  if (wage <= 0) return 0;
  const base = Math.min(Math.max(wage, SOCIAL_SECURITY_WAGE_FLOOR), SOCIAL_SECURITY_WAGE_CAP);
  return roundMoney(base * SOCIAL_SECURITY_RATE);
}

// รายการที่ "ลดค่าจ้าง" จริง (ลาไม่รับค่าจ้าง/ขาด/สาย) — เบิกล่วงหน้า/รายหักอื่นๆ ไม่ใช่การลดค่าจ้าง
// แค่หักจากยอดโอน จึงไม่นับลดฐานประกันสังคม.
const UNPAID_LEAVE_TYPES: PayrollAdjustmentType[] = ["ABSENCE", "LEAVE", "LATE"];

/** employeeId → ยอดขาด/ลา/สายทั้งเดือน — ส่งแถวของ "ทั้งเดือน" เข้ามา (routes โหลดทั้งเดือนอยู่แล้ว). */
export function unpaidLeaveByEmployee(rows: { employeeId: string; type: PayrollAdjustmentType; amount: number }[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of rows) {
    if (!UNPAID_LEAVE_TYPES.includes(r.type)) continue;
    map.set(r.employeeId, (map.get(r.employeeId) ?? 0) + r.amount);
  }
  return map;
}

/** งวด 1 (ครึ่งเดือนแรก): 5% ของค่าจ้างงวดนี้ โดยฐานไม่เกินครึ่งเพดาน — งวด 2 จะเติมส่วนที่เหลือ
 * ให้ทั้งเดือนตรงกับ socialSecurityForWage(ค่าจ้างทั้งเดือน). */
export function firstHalfSocialSecurity(wage: number): number {
  if (wage <= 0) return 0;
  return roundMoney(Math.min(wage, SOCIAL_SECURITY_WAGE_CAP / 2) * SOCIAL_SECURITY_RATE);
}

/** ส่งให้ตัวคำนวณสาขา/โรงงานเมื่อเดือนนั้นใช้ประกันสังคมอัตโนมัติ. */
export interface AutoSocialSecurityInput {
  monthUnpaidLeaveById: Map<string, number>;
  // ขาด/ลา/สาย ที่ลงวันที่ 1–15 — ใช้ประมาณยอดงวด 1 ตอนดูงวด 2 ก่อนงวด 1 ปิดรอบ
  period1UnpaidLeaveById: Map<string, number>;
  // คนที่คิดจากวันทำงานจริง: วันที่ได้ค่าทำงานวันหยุดในงวด 1 (นับรายการ HOLIDAY ที่ลงวันที่ 1–15)
  period1HolidayDaysById: Map<string, number>;
  // …และวันทำงานจริงของงวด 1 ที่ปิดรอบแล้ว (rangeWorkDays − holidayDays ของบรรทัดที่ล็อกไว้)
  period1WorkedDaysById: Map<string, number>;
  // ค่าจ้างพื้นฐานงวด 1 ที่จ่ายไปจริง (จากรอบที่ปิดแล้ว) — ไม่มี = คำนวณงวด 1 ใหม่ด้วยสูตรเดียวกัน
  period1BasePayById: Map<string, number>;
}

/** ประกันสังคมอัตโนมัติของ 1 คน ในรอบที่กำลังคิด. งวด 1 หักส่วนครึ่งเดือน (firstHalfSocialSecurity);
 * รอบสุดท้ายของเดือน (งวด 2 / ออฟฟิส — หรืองวด 1 ของคนที่ลาออกภายในงวด 1 เพราะไม่มีงวด 2 ให้หัก)
 * หักยอดทั้งเดือนลบที่หักไปแล้ว. คืน wage = ฐานค่าจ้างที่ใช้คิดในรอบนั้น (งวด 1 = ค่าจ้างงวด 1,
 * รอบสุดท้าย = ค่าจ้างทั้งเดือน) เก็บลงบรรทัดที่ปิดรอบไว้ให้รายงาน สปส. ใช้ตัวเลขเดียวกัน. */
export function autoSocialSecurity(opts: {
  enabled: boolean;
  isMonthEndPeriod: boolean;
  resignDate?: Date | null;
  rangeEnd: Date;
  basePayThisPeriod: number;
  earlierBasePayThisMonth: number;
  monthUnpaidLeave: number;
  periodUnpaidLeave: number; // ขาด/ลา/สาย dated in THIS period — the first-half base
  alreadyThisMonth: number;
}): { deduction: number; wage: number } {
  if (!opts.enabled) return { deduction: 0, wage: 0 };
  const periodWage = Math.max(0, opts.basePayThisPeriod - opts.periodUnpaidLeave);
  const isFinalForEmployee = opts.isMonthEndPeriod || (opts.resignDate != null && opts.resignDate.getTime() <= opts.rangeEnd.getTime());
  if (!isFinalForEmployee) {
    const wage = roundMoney(Math.max(0, opts.basePayThisPeriod - opts.periodUnpaidLeave));
    return { deduction: periodSocialSecurityMinimum(opts.rangeEnd, periodWage, firstHalfSocialSecurity(wage), opts.alreadyThisMonth), wage };
  }
  const wage = roundMoney(Math.max(0, opts.earlierBasePayThisMonth + opts.basePayThisPeriod - opts.monthUnpaidLeave));
  return { deduction: periodSocialSecurityMinimum(opts.rangeEnd, periodWage, Math.max(0, socialSecurityForWage(wage) - opts.alreadyThisMonth), opts.alreadyThisMonth), wage };
}

// Every payroll amount is displayed/stored as whole baht — over .5 rounds up,
// under .5 rounds down (JS Math.round's default behavior for non-negative
// numbers), no decimal places anywhere in payroll output.
/** A resigned employee whose employment ended before this period even began
 * nets exactly ฿0 (see withinEmployment) but would otherwise still show up
 * as an all-zero row on every payroll report — pure noise once they're fully
 * gone. Only ever hides a resigned employee (resignDate set) whose total for
 * THIS period is genuinely zero; a resigned employee still owed money for
 * partial-period work (resigned mid-period) stays visible as normal. */
export function hideResignedZeroPay<T extends { id: string; totalPay: number }>(
  rows: T[],
  resignDateById: Map<string, Date | null | undefined>
): T[] {
  return rows.filter((r) => !(resignDateById.get(r.id) != null && r.totalPay === 0));
}

export function roundMoney(amount: number): number {
  return Math.round(amount);
}

/** How many days of the flat 30-day standard month a payroll range is "worth":
 * each half-period is worth exactly 15 no matter its real calendar length
 * (งวดที่ 2 of a 31-day month spans 16 real days, of February only 13-14) and a
 * whole month is worth exactly 30 — so a fully-employed month always pays
 * exactly one full salary, and absences only ever dock pay via explicit ledger
 * deductions, never via the calendar. Odd custom ranges keep their raw day
 * count (capped at 30), preserving the legacy behavior for them. */
export function standardRangeDays(monthDates: Date[], rangeStart: Date, rangeEnd: Date): number {
  const monthFirst = monthDates[0];
  const monthLast = monthDates[monthDates.length - 1];
  const startsDay1 = rangeStart.getTime() === monthFirst.getTime();
  const startsDay16 = rangeStart.getUTCDate() === 16;
  const endsDay15 = rangeEnd.getUTCDate() === 15;
  const endsMonthEnd = rangeEnd.getTime() === monthLast.getTime();
  if (startsDay1 && endsDay15) return STANDARD_MONTH_DAYS / 2; // งวดที่ 1
  if (startsDay16 && endsMonthEnd) return STANDARD_MONTH_DAYS / 2; // งวดที่ 2
  if (startsDay1 && endsMonthEnd) return STANDARD_MONTH_DAYS; // whole month
  let days = 0;
  for (const d of monthDates) if (d >= rangeStart && d <= rangeEnd) days++;
  return Math.min(days, STANDARD_MONTH_DAYS);
}

/** The จ่ายตามวัน numerator (out of STANDARD_MONTH_DAYS): full employment
 * across the range earns the range's full standard worth; a mid-range
 * hire/resignation prorates proportionally within it, then rounds UP to a
 * whole day (13.13 → 14) — fractions always favor the employee and the
 * displayed X/30 stays a clean integer. */
export function standardPaidDays(paidCalendarDays: number, rangeCalendarDays: number, rangeStandardDays: number): number {
  if (rangeCalendarDays <= 0 || paidCalendarDays <= 0) return 0;
  if (paidCalendarDays >= rangeCalendarDays) return rangeStandardDays;
  return Math.ceil((paidCalendarDays / rangeCalendarDays) * rangeStandardDays);
}

export interface EmployeeChangeLogLike {
  employeeId: string;
  createdAt: Date;
  changes: unknown;
  // First pay period the change applies to (a UTC-midnight date), when the
  // person typing it said so; null = effective the moment it was typed.
  effectiveFrom?: Date | null;
}

/** Calendar dates are stored as UTC midnight; a period is only really over at
 * the end of its last day in Thai time (UTC+7) = rangeEnd + 24h - 7h. */
export function rangeEndCutoffTime(rangeEnd: Date): Date {
  return new Date(rangeEnd.getTime() + 17 * 60 * 60 * 1000);
}

/** Is this change already in force for a period ending on rangeEnd? One that
 * names its own effective period counts from that period's first day; one
 * that doesn't counts from the moment it was typed (Thai time). */
export function changeInEffectFor(log: EmployeeChangeLogLike, rangeEnd: Date): boolean {
  if (log.effectiveFrom) return log.effectiveFrom <= rangeEnd;
  return log.createdAt <= rangeEndCutoffTime(rangeEnd);
}

/** The value of `field` that a period ending on rangeEnd should be paid at.
 *
 * A raise typed AFTER a period ended must not bounce that period — unless
 * whoever typed it said it applies from an earlier งวด (effectiveFrom), in
 * which case it must. So: of all the changes to `field` that ARE in force for
 * this period, the most recently typed one wins and its `to` is the answer;
 * if none is in force yet, the answer is the `from` of the earliest change
 * (the figure before anyone touched it). Later-typed changes that are not in
 * force for this period are simply ignored, however many of them there are.
 *
 * Only employees who have at least one not-yet-in-force change appear in the
 * map — for everyone else the current value is already the right one. Pass
 * every UPDATE-action log for those employees, not just recent ones. */
export function fieldValueAsOfRangeEnd(logs: EmployeeChangeLogLike[], rangeEnd: Date, field: string): Map<string, number | null> {
  type FieldChange = { log: EmployeeChangeLogLike; from: unknown; to: unknown };
  const byEmployee = new Map<string, FieldChange[]>();
  for (const log of logs) {
    const change = (log.changes as Record<string, { from: unknown; to: unknown }> | null)?.[field];
    if (!change) continue;
    const list = byEmployee.get(log.employeeId) ?? [];
    list.push({ log, from: change.from, to: change.to });
    byEmployee.set(log.employeeId, list);
  }

  const toNumber = (v: unknown) => (v == null ? null : Number(v));
  const asOf = new Map<string, number | null>();
  for (const [employeeId, changes] of byEmployee) {
    changes.sort((a, b) => a.log.createdAt.getTime() - b.log.createdAt.getTime());
    const pending = changes.filter((c) => !changeInEffectFor(c.log, rangeEnd));
    if (pending.length === 0) continue; // nothing typed "for later" — current value stands
    const inForce = changes.filter((c) => changeInEffectFor(c.log, rangeEnd));
    asOf.set(employeeId, inForce.length > 0 ? toNumber(inForce[inForce.length - 1].to) : toNumber(changes[0].from));
  }
  return asOf;
}

/** Groups raw adjustment rows (already filtered to the date range being
 * priced) by employeeId into the {otAmount, deductionAmount, ...} shape
 * computeBranchPayrollRows/the factory payroll route expect. Shared because
 * BranchPayrollAdjustment and FactoryPayrollAdjustment have identical shape. */
export function buildAdjustmentMap(rows: { employeeId: string; type: PayrollAdjustmentType; amount: number }[]): AdjustmentMap {
  const map: AdjustmentMap = new Map();
  for (const r of rows) {
    const totals =
      map.get(r.employeeId) ??
      { otAmount: 0, holidayAmount: 0, transportPay: 0, otherIncomeAmount: 0, deductionAmount: 0, unpaidLeaveAmount: 0, advanceAmount: 0, otCount: 0, holidayCount: 0, leaveCount: 0 };
    switch (r.type) {
      case "OT":
        totals.otAmount += r.amount;
        totals.otCount += 1;
        break;
      case "HOLIDAY":
        totals.holidayAmount += r.amount;
        totals.holidayCount += 1;
        break;
      case "TRANSPORT_ADVANCE":
      case "TRANSPORT_REPAY":
        totals.transportPay += r.amount;
        break;
      case "OTHER_INCOME":
      case "REWARD":
      case "BACK_PAY":
      case "BONUS":
        totals.otherIncomeAmount += r.amount;
        break;
      default: // ABSENCE, LEAVE, LATE, ADVANCE, OTHER_DEDUCTION, OTHER_ADVANCE, WELFARE_FUND
        totals.deductionAmount += r.amount;
        if (UNPAID_LEAVE_TYPES.includes(r.type)) totals.unpaidLeaveAmount += r.amount;
        if (r.type === "ADVANCE") totals.advanceAmount += r.amount;
        if (r.type === "LEAVE") totals.leaveCount += 1;
    }
    map.set(r.employeeId, totals);
  }
  return map;
}

/** OT only ever pays out in the end-of-month period (BRANCH_PERIOD_2) — an OT
 * entry recorded earlier in the month waits until then, and BRANCH_PERIOD_1
 * never pays OT at all. Every other adjustment type (ABSENCE/LEAVE/LATE/ADVANCE/
 * HOLIDAY/TRANSPORT_ADVANCE/TRANSPORT_REPAY/OTHER_INCOME/OTHER_DEDUCTION) stays
 * scoped to whichever period's date range it actually falls in, same as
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
 * the confirmed pay calendar: branch/factory Period 1 = days 1-15, paid the
 * 20th of the same month; Period 2 = day 16-end, paid the 5th of next month
 * (identical calendar for both branch and factory); PT weekly = Mon-Sun, paid
 * the following Monday; OFFICE_MONTHLY = whole month, paid the 1st of next month. */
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
  if (periodType === "OFFICE_MONTHLY") {
    const periodStart = monthDates[0];
    const periodEnd = monthDates[monthDates.length - 1];
    const nextMonth = nextMonthStr(opts.month);
    const [ny, nm] = nextMonth.split("-").map(Number);
    const payDate = new Date(Date.UTC(ny, nm - 1, 1)); // 1st of next month
    return { periodStart, periodEnd, payDate };
  }
  if (periodType === "BRANCH_PERIOD_1" || periodType === "FACTORY_PERIOD_1") {
    const periodStart = monthDates[0];
    const periodEnd = monthDates[14];
    const payDate = new Date(Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth(), 20));
    return { periodStart, periodEnd, payDate };
  }
  // BRANCH_PERIOD_2 / FACTORY_PERIOD_2 — same 16th-to-end, paid-the-5th-of-next-month calendar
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
  // A ROTATING/FIXED employee paid per day actually worked instead of the
  // usual flat salary/30 proration — see basePay branch in computeBranchPayrollRows.
  isDailyRate?: boolean;
  dailyRateAmount?: number | null;
  // Statutory deductions — see computeStatutoryDeductions below.
  socialSecurityEnabled?: boolean;
  socialSecurityAmountPeriod1?: number | null;
  socialSecurityAmountPeriod2?: number | null;
  // Automatic months: base = worked days × daily rate — see Employee.socialSecurityByWorkedDays.
  socialSecurityByWorkedDays?: boolean;
  withholdingTaxEnabled?: boolean;
  // Who actually receives this pay — informational passthrough only, never
  // affects any amount here. See the PaymentChannel enum.
  paymentChannel?: PaymentChannel;
}

/** Social security is two independent manager-typed flat baht amounts — one
 * deducted every time Period 1 is paid, the other every time Period 2 is paid
 * (HR splits the real monthly SSO contribution across the two pay periods
 * however they choose; neither is derived from the other). `isSecondHalf`
 * picks which of the two applies — the same boolean the utility-bill deduction
 * already uses to tell branch Period 2 / factory second-half apart from
 * Period 1 / first-half. Withholding tax is a flat 3% of NET income for that
 * period — every real taxable addition (basePay/OT/Holiday Pay/transport)
 * minus ABSENCE/LEAVE/LATE/ADVANCE/OTHER_DEDUCTION ledger entries, but NOT
 * utility or social security (those come out of what's left after WHT, not
 * before) — computed every time this is called, since real WHT is withheld
 * on every payment. OTHER_INCOME is deliberately excluded from this base: it
 * represents reimbursement for money the employee already paid out of pocket
 * (employee ID card, drug test, etc.), not real taxable income. */
export function computeStatutoryDeductions(
  netBeforeWithholding: number,
  staff: { socialSecurityEnabled?: boolean; socialSecurityAmountPeriod1?: number | null; socialSecurityAmountPeriod2?: number | null; withholdingTaxEnabled?: boolean },
  isSecondHalf: boolean,
  // What this month's earlier period already took, so Period 1 + Period 2
  // never exceed SOCIAL_SECURITY_MONTHLY_CAP together. 0 for Period 1.
  socialSecurityAlreadyThisMonth = 0
): { socialSecurityDeduction: number; withholdingTax: number } {
  const configured = staff.socialSecurityEnabled ? ((isSecondHalf ? staff.socialSecurityAmountPeriod2 : staff.socialSecurityAmountPeriod1) ?? 0) : 0;
  const room = Math.max(0, SOCIAL_SECURITY_MONTHLY_CAP - socialSecurityAlreadyThisMonth);
  const socialSecurityDeduction = roundMoney(Math.min(configured, room));
  const withholdingTax = staff.withholdingTaxEnabled ? roundMoney(Math.max(0, netBeforeWithholding) * 0.03) : 0;
  return { socialSecurityDeduction, withholdingTax };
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
  transportPay: number; // TRANSPORT_ADVANCE + TRANSPORT_REPAY combined — manual ledger entries, additive, never deferred
  otherIncomeAmount: number; // OTHER_INCOME — additive, never deferred
  deductionAmount: number; // ABSENCE + LEAVE + LATE + ADVANCE + OTHER_DEDUCTION combined
  unpaidLeaveAmount: number; // ABSENCE + LEAVE + LATE alone — the part that really lowers wages (social security base)
  advanceAmount: number; // ADVANCE alone (also included in deductionAmount) — shown/edited as its own เงินเดือนล่วงหน้า column
  otCount: number;
  holidayCount: number;
  leaveCount: number;
}
export type AdjustmentMap = Map<string, AdjustmentTotals>; // employeeId -> totals for this range

export interface RoomLike {
  id: string;
  occupantCount: number;
}

export interface UtilityShare {
  amount: number;
  billEntered: boolean;
}

export interface UtilityRoomInput {
  id: string;
  occupantIds: string[]; // CURRENT members — only used for rooms whose bill isn't in yet
  chargeable: boolean; // false = company covers it entirely (INSIDE_FACTORY rooms)
}

export interface UtilityBillInput {
  roomId: string;
  totalBill: number;
  occupantIds: string[]; // who lived there when the bill was typed — [] for legacy rows
}

/** Per-employee share of a room's utility bill, split among whoever lived in
 * the room AT THE MOMENT THE BILL WAS TYPED (occupantIds frozen on the bill).
 * That snapshot is what keeps an already-paid month from silently changing
 * when someone moves in or out later — the divisor and the payer list are both
 * fixed at entry time. Legacy bills stored before the snapshot existed fall
 * back to the room's current membership, which is the old behavior. */
export function buildUtilityShares(rooms: UtilityRoomInput[], bills: UtilityBillInput[]): Map<string, UtilityShare> {
  const billByRoomId = new Map(bills.map((b) => [b.roomId, b]));
  const shares = new Map<string, UtilityShare>();
  for (const room of rooms) {
    if (!room.chargeable) continue;
    const bill = billByRoomId.get(room.id);
    if (!bill) {
      // No bill typed yet — flag the people currently living there so the
      // payroll table can warn "ยังไม่กรอกบิล" instead of silently charging 0.
      for (const employeeId of room.occupantIds) shares.set(employeeId, { amount: 0, billEntered: false });
      continue;
    }
    const payers = bill.occupantIds.length > 0 ? bill.occupantIds : room.occupantIds;
    if (payers.length === 0) continue;
    const perPerson = Math.max(0, bill.totalBill - COMPANY_UTILITY_ALLOWANCE) / payers.length;
    for (const employeeId of payers) shares.set(employeeId, { amount: perPerson, billEntered: true });
  }
  return shares;
}

export interface BranchPayrollRow {
  id: string;
  name: string;
  employeeType: EmployeeType;
  salary: number;
  monthlyWorkDays: number;
  rangeWorkDays: number;
  rangeOffDays: number;
  paidCalendarDays: number; // standard-days employed in range (out of STANDARD_MONTH_DAYS) — the FIXED/ROTATING basePay numerator; a full half-period is always 15, a full month always 30
  otDays: number; // count of OT-type adjustment entries in range (informational; otPay is the actual sum)
  holidayDays: number; // count of HOLIDAY-type adjustment entries in range (informational; holidayPay is the actual sum)
  leaveDays: number; // count of LEAVE-type adjustment entries in range (informational)
  halfDays: number;
  specialDays: number; // PART_TIME days paid a one-off manager-typed rate instead of salary/HALF_DAY_RATE
  basePay: number;
  otPay: number;
  holidayPay: number; // sum of HOLIDAY adjustment amounts in range — additive, paid in whichever period it's dated (unlike OT)
  transportPay: number; // sum of TRANSPORT_ADVANCE + TRANSPORT_REPAY adjustment amounts in range — manual ledger entries, never deferred
  otherIncomeAmount: number; // sum of OTHER_INCOME adjustment amounts in range
  adjustmentDeduction: number; // sum of ABSENCE + LEAVE + LATE + ADVANCE + OTHER_DEDUCTION adjustment amounts in range
  advanceAmount: number; // the ADVANCE (เงินเดือนล่วงหน้า) slice of adjustmentDeduction — surfaced as its own editable column
  utilityDeduction: number;
  utilityBillEntered: boolean;
  socialSecurityDeduction: number; // manager-typed flat amount; once-a-month, same gate as utilityDeduction
  socialSecurityWage: number | null; // automatic months only: the month's wage the deduction was computed from (0 on a non-final period)
  withholdingTax: number; // 3% of net taxable income (excludes OTHER_INCOME reimbursements), every period
  totalPay: number;
  paymentChannel: PaymentChannel;
}

export interface ComputeBranchPayrollParams {
  monthDates: Date[];
  rangeStart: Date;
  rangeEnd: Date;
  staffList: PayrollStaffInput[];
  weeklyByStaff: WeeklyPatternMap;
  overrideByKey: OverrideMap; // key: `${employeeId}:${dateKey}`
  adjustments: AdjustmentMap; // employeeId -> totals already scoped to [rangeStart, rangeEnd]
  utilityShares: Map<string, UtilityShare>; // employeeId -> frozen split, from buildUtilityShares
  applyUtilityDeduction: boolean;
  // Period 2 only: what Period 1 of the same month actually deducted per
  // employee (frozen line when Period 1 is closed — see loadPeriod1SocialSecurity).
  // Missing entries fall back to the employee's configured Period 1 amount.
  socialSecurityPeriod1ById?: Map<string, number>;
  // ภาษีที่ HR ตั้งเองทั้งเดือนจากหน้าภงด.1 (MonthlyTaxOverride) และภาษีที่งวด 1 หักไปจริง
  // (บรรทัดที่ปิดรอบแล้ว) — ดู withholdingWithOverride.
  taxOverrideById?: Map<string, number>;
  withholdingPeriod1ById?: Map<string, number>;
  // เดือนที่ใช้ประกันสังคมอัตโนมัติ (usesAutoSocialSecurity) — ไม่ส่ง = ใช้ตัวเลขที่ HR ตั้งแบบเดิม
  autoSocialSecurity?: AutoSocialSecurityInput;
}

/** ภาษีที่ HR ตั้งเองในรายงานภงด.1 แทนที่ภาษีที่ระบบคำนวณทั้งเดือน — ต้องหักจากเงินเดือนจริง
 * ไม่ใช่แค่ตัวเลขในรายงาน ไม่งั้นยอดที่ยื่นสรรพากรกับยอดที่หักพนักงานจะไม่ตรงกัน. หักทั้งก้อนใน
 * รอบสุดท้ายของเดือน (งวด 2 / รอบเดือนของออฟฟิส) งวด 1 ไม่หักเลย; ถ้างวด 1 ปิดไปแล้วก่อนตั้งค่า
 * (หักตามสูตรเดิมไปแล้ว) งวด 2 หักเฉพาะส่วนที่เหลือเพื่อให้รวมทั้งเดือนเท่ายอดที่ตั้ง. */
export function withholdingWithOverride(
  computed: number,
  override: number | undefined,
  isFinalPeriodOfMonth: boolean,
  alreadyWithheldThisMonth: number
): number {
  if (override == null) return computed;
  if (!isFinalPeriodOfMonth) return 0;
  return roundMoney(Math.max(0, override - alreadyWithheldThisMonth));
}

/** Social security already taken this month before the period being priced:
 * nothing for Period 1; for Period 2 the frozen Period 1 figure when available,
 * else what Period 1 would have deducted under the same cap. */
export function socialSecurityAlreadyThisMonth(
  isSecondHalf: boolean,
  staff: { id: string; socialSecurityEnabled?: boolean; socialSecurityAmountPeriod1?: number | null },
  period1ById?: Map<string, number>
): number {
  if (!isSecondHalf) return 0;
  const frozen = period1ById?.get(staff.id);
  if (frozen != null) return frozen;
  return staff.socialSecurityEnabled ? Math.min(staff.socialSecurityAmountPeriod1 ?? 0, SOCIAL_SECURITY_MONTHLY_CAP) : 0;
}

/** basePay + day tallies for one branch employee over [rangeStart, rangeEnd] —
 * the period being priced, and (automatic social security) the same month's
 * Period 1 when its frozen figure isn't available yet. */
function branchBasePayForRange(
  s: PayrollStaffInput,
  weekly: Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null; shiftLength: ShiftLength }>>,
  overrideByKey: OverrideMap,
  monthDates: Date[],
  rangeStart: Date,
  rangeEnd: Date
) {
  let rangeWorkDays = 0;
  let rangeOffDays = 0;
  let halfDays = 0;
  let specialDays = 0;
  let specialPayTotal = 0;
  // Calendar days actually employed within this period (clipped by
  // hireDate/resignDate) — normalized below into the FIXED/ROTATING basePay
  // numerator. Counts every day regardless of WORKING/OFF status, since rest
  // days are paid.
  let paidCalendarDays = 0;
  let rangeCalendarDays = 0;
  for (const d of monthDates) {
    if (d < rangeStart || d > rangeEnd) continue;
    rangeCalendarDays++;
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
    } else if (actual.status === "OFF") {
      rangeOffDays++;
    }
  }

  // A full half-period is always worth exactly 15/30 and a full month 30/30,
  // regardless of the real calendar length (16-31 Aug, 16-28 Feb) — see
  // standardRangeDays. Partial employment prorates within the range.
  const paidStandardDays = standardPaidDays(paidCalendarDays, rangeCalendarDays, standardRangeDays(monthDates, rangeStart, rangeEnd));

  let basePay: number;
  if (s.employeeType === "PART_TIME") {
    // salary field = full-day rate; half-day shifts pay a flat rate instead;
    // special-rate days (urgent ad hoc call-ins) pay whatever amount the
    // manager typed for that day, replacing both entirely.
    const fullDays = rangeWorkDays - halfDays - specialDays;
    basePay = s.salary * fullDays + HALF_DAY_RATE * halfDays + specialPayTotal;
  } else if (s.isDailyRate) {
    // Permanent (ROTATING/FIXED) staff paid per day actually worked instead
    // of the flat salary/30 proration — rest/off days are NOT paid, unlike
    // the normal FIXED/ROTATING model. Rate is manually typed, never derived.
    basePay = (s.dailyRateAmount ?? 0) * rangeWorkDays;
  } else {
    basePay = s.salary * (paidStandardDays / STANDARD_MONTH_DAYS);
  }
  return { basePay, rangeWorkDays, rangeOffDays, halfDays, specialDays, paidStandardDays };
}

/** What Period 1 takes (or took) for one person — frozen figure when Period 1 is
 * closed, else the same rule Period 1 applies, so a Period 2 preview before
 * Period 1 closes already shows the right remainder. */
function period1SocialSecurity(opts: {
  enabled: boolean;
  frozen: number | undefined;
  period1Wage: number;
  resignedInPeriod1: boolean;
  periodEnd: Date;
}): number {
  if (opts.frozen != null) return opts.frozen;
  if (!opts.enabled) return 0;
  const wage = Math.max(0, opts.period1Wage);
  const deduction = opts.resignedInPeriod1 ? socialSecurityForWage(wage) : firstHalfSocialSecurity(wage);
  return periodSocialSecurityMinimum(opts.periodEnd, wage, deduction);
}

/** Social security for someone whose base is worked days × daily rate
 * (Employee.socialSecurityByWorkedDays). Period 1: 5% of its own wage (no
 * half-cap); the final period of the month: the month's 5% (cap 875) minus
 * what Period 1 took. Callers pass wages net of ขาด/ลา/สาย: leave lives only in
 * the ledger — the schedule still says WORKING on those days. */
export function workedDaysSocialSecurity(opts: {
  enabled: boolean;
  isFinalForEmployee: boolean;
  wageThisPeriod: number;
  earlierWageThisMonth: number;
  alreadyThisMonth: number;
  rangeEnd: Date;
}): { deduction: number; wage: number } {
  if (!opts.enabled) return { deduction: 0, wage: 0 };
  if (!opts.isFinalForEmployee) {
    const wage = roundMoney(Math.max(0, opts.wageThisPeriod));
    const deduction = wage <= 0 ? 0 : roundMoney(Math.min(wage, SOCIAL_SECURITY_WAGE_CAP) * SOCIAL_SECURITY_RATE);
    return { deduction: periodSocialSecurityMinimum(opts.rangeEnd, opts.wageThisPeriod, deduction, opts.alreadyThisMonth), wage };
  }
  const wage = roundMoney(Math.max(0, opts.earlierWageThisMonth + opts.wageThisPeriod));
  return { deduction: periodSocialSecurityMinimum(opts.rangeEnd, opts.wageThisPeriod, Math.max(0, socialSecurityForWage(wage) - opts.alreadyThisMonth), opts.alreadyThisMonth), wage };
}

/** Day 1–15 of the month — Period 1's range, for pricing it from Period 2. */
function period1Range(monthDates: Date[]): [Date, Date] {
  return [monthDates[0], monthDates[Math.min(14, monthDates.length - 1)]];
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
    utilityShares,
    applyUtilityDeduction,
    socialSecurityPeriod1ById,
    taxOverrideById,
    withholdingPeriod1ById,
    autoSocialSecurity: auto,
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

    const salary = s.salary;
    const { basePay, rangeWorkDays, rangeOffDays, halfDays, specialDays, paidStandardDays } = branchBasePayForRange(
      s, weekly, overrideByKey, monthDates, rangeStart, rangeEnd
    );
    // OT/holiday/transport/other-income/absence/leave/late are all
    // manager-recorded adjustments (see the dedicated "OT/ขาด/ลา/เบิก" page) —
    // always additive/subtractive on top of basePay, never affecting the
    // work-day ratio above.
    const adj = adjustments.get(s.id);
    const otPay = adj?.otAmount ?? 0;
    const holidayPay = adj?.holidayAmount ?? 0;
    const transportPay = adj?.transportPay ?? 0;
    const otherIncomeAmount = adj?.otherIncomeAmount ?? 0;
    const adjustmentDeduction = adj?.deductionAmount ?? 0;
    const advanceAmount = adj?.advanceAmount ?? 0;
    const otDays = adj?.otCount ?? 0;
    const holidayDays = adj?.holidayCount ?? 0;
    const leaveDays = adj?.leaveCount ?? 0;

    let utilityDeduction = 0;
    let utilityBillEntered = true;
    if (applyUtilityDeduction) {
      const share = utilityShares.get(s.id);
      if (share) {
        utilityDeduction = share.amount;
        utilityBillEntered = share.billEntered;
      }
    }

    // otherIncomeAmount excluded — it's advance reimbursement, not taxable income (see computeStatutoryDeductions doc comment).
    const netBeforeWithholding = basePay + otPay + holidayPay + transportPay - adjustmentDeduction;
    const statutory = computeStatutoryDeductions(
      netBeforeWithholding,
      s,
      applyUtilityDeduction,
      socialSecurityAlreadyThisMonth(applyUtilityDeduction, s, socialSecurityPeriod1ById)
    );
    const computedWithholding = statutory.withholdingTax;
    let socialSecurityDeduction = statutory.socialSecurityDeduction;
    let socialSecurityWage: number | null = null;
    if (auto) {
      // Period 2 adds Period 1's pay to reach the whole month's wage — frozen
      // when Period 1 is closed (what was really paid), else re-priced the same way.
      const isPeriod2 = rangeStart.getUTCDate() === 16;
      const [p1Start, p1End] = period1Range(monthDates);
      const earlier = isPeriod2
        ? (auto.period1BasePayById.get(s.id) ?? branchBasePayForRange(s, weekly, overrideByKey, monthDates, p1Start, p1End).basePay)
        : 0;
      const result = s.socialSecurityByWorkedDays
        ? (() => {
            // วันทำงานจริง (ไม่รวมวันที่ได้ค่าทำงานวันหยุด) × ค่าแรงรายวัน
            const dailyRate = s.isDailyRate ? (s.dailyRateAmount ?? 0) : salary / STANDARD_MONTH_DAYS;
            const p1Days = isPeriod2
              ? (auto.period1WorkedDaysById.get(s.id) ??
                branchBasePayForRange(s, weekly, overrideByKey, monthDates, p1Start, p1End).rangeWorkDays - (auto.period1HolidayDaysById.get(s.id) ?? 0))
              : 0;
            // Leave is subtracted by amount, not by counting rows: a row can be a half
            // day, or 0 for paid leave. The schedule stays WORKING on leave days.
            const earlierWage = Math.max(0, Math.max(0, p1Days) * dailyRate - (auto.period1UnpaidLeaveById.get(s.id) ?? 0));
            const p1Taken = socialSecurityPeriod1ById?.get(s.id);
            return workedDaysSocialSecurity({
              rangeEnd,
              enabled: !!s.socialSecurityEnabled,
              isFinalForEmployee: applyUtilityDeduction || (s.resignDate != null && s.resignDate.getTime() <= rangeEnd.getTime()),
              wageThisPeriod: Math.max(0, Math.max(0, rangeWorkDays - holidayDays) * dailyRate - (adj?.unpaidLeaveAmount ?? 0)),
              earlierWageThisMonth: earlierWage,
              alreadyThisMonth: isPeriod2
                ? (p1Taken ?? workedDaysSocialSecurity({ enabled: !!s.socialSecurityEnabled, isFinalForEmployee: false, wageThisPeriod: earlierWage, earlierWageThisMonth: 0, alreadyThisMonth: 0, rangeEnd: p1End }).deduction)
                : 0,
            });
          })()
        : autoSocialSecurity({
        enabled: !!s.socialSecurityEnabled,
        isMonthEndPeriod: applyUtilityDeduction,
        resignDate: s.resignDate,
        rangeEnd,
        basePayThisPeriod: basePay,
        earlierBasePayThisMonth: earlier,
        monthUnpaidLeave: auto.monthUnpaidLeaveById.get(s.id) ?? 0,
        periodUnpaidLeave: adj?.unpaidLeaveAmount ?? 0,
        alreadyThisMonth: isPeriod2
          ? period1SocialSecurity({
              enabled: !!s.socialSecurityEnabled,
              frozen: socialSecurityPeriod1ById?.get(s.id),
              period1Wage: earlier - (auto.period1UnpaidLeaveById.get(s.id) ?? 0),
              resignedInPeriod1: s.resignDate != null && s.resignDate.getTime() <= p1End.getTime(),
              periodEnd: p1End,
            })
          : 0,
      });
      socialSecurityDeduction = result.deduction;
      socialSecurityWage = result.wage;
    }
    const withholdingTax = withholdingWithOverride(
      computedWithholding,
      taxOverrideById?.get(s.id),
      applyUtilityDeduction,
      withholdingPeriod1ById?.get(s.id) ?? 0
    );

    const totalPay = basePay + otPay + holidayPay + transportPay + otherIncomeAmount - utilityDeduction - adjustmentDeduction - socialSecurityDeduction - withholdingTax;

    return {
      id: s.id,
      name: s.name,
      employeeType: s.employeeType,
      salary,
      monthlyWorkDays,
      rangeWorkDays,
      rangeOffDays,
      paidCalendarDays: paidStandardDays,
      otDays,
      holidayDays,
      leaveDays,
      halfDays,
      specialDays,
      basePay: roundMoney(basePay),
      otPay: roundMoney(otPay),
      holidayPay: roundMoney(holidayPay),
      transportPay: roundMoney(transportPay),
      otherIncomeAmount: roundMoney(otherIncomeAmount),
      adjustmentDeduction: roundMoney(adjustmentDeduction),
      advanceAmount: roundMoney(advanceAmount),
      utilityDeduction: roundMoney(utilityDeduction),
      utilityBillEntered,
      socialSecurityDeduction,
      socialSecurityWage,
      withholdingTax,
      totalPay: roundMoney(totalPay),
      paymentChannel: s.paymentChannel ?? "OWN_ACCOUNT",
    };
  });
}

export interface PtPayrollRow {
  id: string;
  name: string;
  salary: number;
  rangeWorkDays: number;
  halfDays: number;
  specialDays: number;
  basePay: number;
  socialSecurityDeduction: number;
  withholdingTax: number;
  totalPay: number;
}

/** True if `d` is the last calendar day of its month — used to gate PT's
 * once-a-month social security deduction to whichever week contains it,
 * since PT weeks (Mon-Sun) don't align to month boundaries. */
function isLastDayOfMonth(d: Date): boolean {
  const next = new Date(d.getTime() + 86400000);
  return next.getUTCMonth() !== d.getUTCMonth();
}

export interface ComputePtWeeklyParams {
  weekDates: Date[]; // exactly 7 dates, Mon..Sun — may cross a calendar-month boundary
  staffList: PayrollStaffInput[]; // PART_TIME only
  weeklyByStaff: WeeklyPatternMap;
  overrideByKey: OverrideMap;
  socialSecurityAlreadyThisMonthById?: Map<string, number>;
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
    // PT has no Period 1/2 concept (paid weekly) — unlike branch/factory, social
    // security here is the FULL monthly amount (both fields summed), deducted
    // once in whichever week contains the month's last day. From the approved
    // effective period, a low-wage week also takes the per-period minimum;
    // closed earlier weeks reduce the remaining monthly cap. WHT ignores the
    // isSecondHalf param entirely, so passing `false` here is harmless.
    const containsMonthEnd = weekDates.some(isLastDayOfMonth);
    const { withholdingTax } = computeStatutoryDeductions(basePay, s, false);
    const configuredSocialSecurity = roundMoney(
      s.socialSecurityEnabled && containsMonthEnd
        ? Math.min((s.socialSecurityAmountPeriod1 ?? 0) + (s.socialSecurityAmountPeriod2 ?? 0), SOCIAL_SECURITY_MONTHLY_CAP)
        : 0
    );
    const periodEnd = weekDates[weekDates.length - 1];
    const alreadyThisMonth = params.socialSecurityAlreadyThisMonthById?.get(s.id) ?? 0;
    const remainingSocialSecurity = dateKey(periodEnd) >= SOCIAL_SECURITY_PERIOD_MINIMUM_FROM
      ? Math.min(configuredSocialSecurity, Math.max(0, SOCIAL_SECURITY_MONTHLY_CAP - alreadyThisMonth))
      : configuredSocialSecurity;
    const socialSecurityDeduction = s.socialSecurityEnabled
      ? periodSocialSecurityMinimum(periodEnd, basePay, remainingSocialSecurity, alreadyThisMonth)
      : 0;
    const totalPay = basePay - socialSecurityDeduction - withholdingTax;
    return {
      id: s.id,
      name: s.name,
      salary: s.salary,
      rangeWorkDays,
      halfDays,
      specialDays,
      basePay: roundMoney(basePay),
      socialSecurityDeduction,
      withholdingTax,
      totalPay: roundMoney(totalPay),
    };
  });
}

export interface FactoryPayrollRow {
  id: string;
  name: string;
  position: string | null;
  salary: number;
  monthlyWorkDays: number;
  rangeWorkDays: number;
  rangeOffDays: number;
  paidCalendarDays: number;
  leaveDays: number;
  otHours: number;
  otDays: number;
  holidayDays: number;
  basePay: number;
  otPay: number;
  holidayPay: number;
  transportPay: number;
  otherIncomeAmount: number;
  adjustmentDeduction: number;
  advanceAmount: number;
  utilityDeduction: number;
  utilityBillEntered: boolean;
  socialSecurityDeduction: number;
  socialSecurityWage: number | null; // automatic months only — see BranchPayrollRow
  withholdingTax: number;
  totalPay: number;
  paymentChannel: PaymentChannel;
}

export interface FactoryEmployeeInput {
  id: string;
  name: string;
  position: string | null;
  salary: number;
  roomId: string | null;
  hireDate: Date | null;
  resignDate: Date | null;
  socialSecurityEnabled: boolean;
  socialSecurityAmountPeriod1: number | null;
  socialSecurityAmountPeriod2: number | null;
  withholdingTaxEnabled: boolean;
  paymentChannel?: PaymentChannel;
}

export interface FactoryAttendanceRecord {
  date: Date;
  status: string; // "WORKING" | "OFF" | ...
  otHours: number;
}

export interface FactoryRoomLike {
  id: string;
  location: string; // "INSIDE_FACTORY" | "OUTSIDE_FACTORY"
  occupantCount: number;
}

export interface ComputeFactoryPayrollParams {
  monthDates: Date[];
  rangeStart: Date;
  rangeEnd: Date;
  employees: FactoryEmployeeInput[];
  attendanceByEmployee: Map<string, FactoryAttendanceRecord[]>;
  adjustments: AdjustmentMap;
  utilityShares: Map<string, UtilityShare>; // employeeId -> frozen split, from buildUtilityShares
  applyUtilityDeduction: boolean;
  isSecondHalf: boolean;
  // Second half only: Period 1's actual social security per employee (see ComputeBranchPayrollParams).
  socialSecurityPeriod1ById?: Map<string, number>;
  // ภาษีที่ตั้งเองทั้งเดือน + ภาษีที่งวด 1 หักไปจริง — ดู withholdingWithOverride.
  taxOverrideById?: Map<string, number>;
  withholdingPeriod1ById?: Map<string, number>;
  // เดือนที่ใช้ประกันสังคมอัตโนมัติ — ดู ComputeBranchPayrollParams.autoSocialSecurity
  autoSocialSecurity?: AutoSocialSecurityInput;
}

/** Factory basePay over a range: salary prorated by standard days employed. */
function factoryBasePayForRange(e: FactoryEmployeeInput, monthDates: Date[], rangeStart: Date, rangeEnd: Date) {
  let paidCalendarDays = 0;
  let rangeCalendarDays = 0;
  for (const d of monthDates) {
    if (d < rangeStart || d > rangeEnd) continue;
    rangeCalendarDays++;
    if (!withinEmployment(d, e.hireDate, e.resignDate)) continue;
    paidCalendarDays++;
  }
  const paidStandardDays = standardPaidDays(paidCalendarDays, rangeCalendarDays, standardRangeDays(monthDates, rangeStart, rangeEnd));
  return { basePay: e.salary * (paidStandardDays / STANDARD_MONTH_DAYS), paidStandardDays };
}

/** Factory's equivalent of computeBranchPayrollRows — same statutory-deduction
 * and utility-bill mechanics, but keyed off FactoryDailyAttendance (informational
 * work/off day counts) instead of a weekly shift pattern, and utility deduction
 * only applies to rooms located OUTSIDE_FACTORY (INSIDE_FACTORY rooms are a
 * flat company-covered lump sum, never charged to workers). */
export function computeFactoryPayrollRows(params: ComputeFactoryPayrollParams): FactoryPayrollRow[] {
  const { monthDates, rangeStart, rangeEnd, employees, attendanceByEmployee, adjustments, utilityShares, applyUtilityDeduction, isSecondHalf } = params;

  return employees.map((e) => {
    const records = attendanceByEmployee.get(e.id) ?? [];

    // Informational only — basePay no longer depends on daily attendance
    // being marked at all, see below.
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
      otHoursInRange += r.otHours;
    }

    const adj = adjustments.get(e.id);
    const otPay = adj?.otAmount ?? 0;
    const holidayPay = adj?.holidayAmount ?? 0;
    const transportPay = adj?.transportPay ?? 0;
    const otherIncomeAmount = adj?.otherIncomeAmount ?? 0;
    const adjustmentDeduction = adj?.deductionAmount ?? 0;
    const advanceAmount = adj?.advanceAmount ?? 0;
    const otDays = adj?.otCount ?? 0;
    const holidayDays = adj?.holidayCount ?? 0;
    const leaveDays = adj?.leaveCount ?? 0;

    // Everyone is assumed employed the full month by default — basePay is
    // standard-days employed in this range over a flat 30-day month, same as
    // branch payroll: a full half-period is always exactly 15/30 regardless of
    // real calendar length (see standardRangeDays).
    const salary = e.salary;
    const { basePay, paidStandardDays } = factoryBasePayForRange(e, monthDates, rangeStart, rangeEnd);

    let utilityDeduction = 0;
    let utilityBillEntered = true;
    if (applyUtilityDeduction) {
      const share = utilityShares.get(e.id);
      if (share) {
        utilityDeduction = share.amount;
        utilityBillEntered = share.billEntered;
      }
    }

    // otherIncomeAmount excluded — it's advance reimbursement, not taxable income (see computeStatutoryDeductions doc comment).
    const netBeforeWithholding = basePay + otPay + holidayPay + transportPay - adjustmentDeduction;
    const statutory = computeStatutoryDeductions(
      netBeforeWithholding,
      {
        socialSecurityEnabled: e.socialSecurityEnabled,
        socialSecurityAmountPeriod1: e.socialSecurityAmountPeriod1,
        socialSecurityAmountPeriod2: e.socialSecurityAmountPeriod2,
        withholdingTaxEnabled: e.withholdingTaxEnabled,
      },
      isSecondHalf,
      socialSecurityAlreadyThisMonth(isSecondHalf, e, params.socialSecurityPeriod1ById)
    );
    const computedWithholding = statutory.withholdingTax;
    let socialSecurityDeduction = statutory.socialSecurityDeduction;
    let socialSecurityWage: number | null = null;
    const auto = params.autoSocialSecurity;
    if (auto) {
      const isPeriod2 = rangeStart.getUTCDate() === 16;
      const [p1Start, p1End] = period1Range(monthDates);
      const earlier = isPeriod2 ? (auto.period1BasePayById.get(e.id) ?? factoryBasePayForRange(e, monthDates, p1Start, p1End).basePay) : 0;
      const result = autoSocialSecurity({
        enabled: e.socialSecurityEnabled,
        isMonthEndPeriod: isSecondHalf,
        resignDate: e.resignDate,
        rangeEnd,
        basePayThisPeriod: basePay,
        earlierBasePayThisMonth: earlier,
        monthUnpaidLeave: auto.monthUnpaidLeaveById.get(e.id) ?? 0,
        periodUnpaidLeave: adj?.unpaidLeaveAmount ?? 0,
        alreadyThisMonth: isPeriod2
          ? period1SocialSecurity({
              enabled: e.socialSecurityEnabled,
              frozen: params.socialSecurityPeriod1ById?.get(e.id),
              period1Wage: earlier - (auto.period1UnpaidLeaveById.get(e.id) ?? 0),
              resignedInPeriod1: e.resignDate != null && e.resignDate.getTime() <= p1End.getTime(),
              periodEnd: p1End,
            })
          : 0,
      });
      socialSecurityDeduction = result.deduction;
      socialSecurityWage = result.wage;
    }
    const withholdingTax = withholdingWithOverride(
      computedWithholding,
      params.taxOverrideById?.get(e.id),
      isSecondHalf,
      params.withholdingPeriod1ById?.get(e.id) ?? 0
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
      paidCalendarDays: paidStandardDays,
      leaveDays,
      otHours: otHoursInRange,
      otDays,
      holidayDays,
      basePay: roundMoney(basePay),
      otPay: roundMoney(otPay),
      holidayPay: roundMoney(holidayPay),
      transportPay: roundMoney(transportPay),
      otherIncomeAmount: roundMoney(otherIncomeAmount),
      adjustmentDeduction: roundMoney(adjustmentDeduction),
      advanceAmount: roundMoney(advanceAmount),
      utilityDeduction: roundMoney(utilityDeduction),
      utilityBillEntered,
      socialSecurityDeduction,
      socialSecurityWage,
      withholdingTax,
      totalPay: roundMoney(totalPay),
      paymentChannel: e.paymentChannel ?? "OWN_ACCOUNT",
    };
  });
}

export interface OfficePayrollRow {
  id: string;
  name: string;
  position: string | null;
  salary: number;
  paidCalendarDays: number;
  leaveDays: number;
  basePay: number;
  otPay: number;
  holidayPay: number; // ค่าทำงานวันหยุด ledger entries in the month
  transportPay: number; // ค่ารถเบิกล่วงหน้า/เบิกคืน ledger entries in the month
  otherIncomeAmount: number; // flat monthly allowance + OTHER_INCOME/REWARD/BACK_PAY/BONUS ledger entries combined
  adjustmentDeduction: number; // ABSENCE/LEAVE/LATE/ADVANCE/OTHER_DEDUCTION/OTHER_ADVANCE/WELFARE_FUND combined
  advanceAmount: number; // เงินเดือนล่วงหน้า — ADVANCE alone (also included in adjustmentDeduction above)
  tiktokCommission: number; // sum of this employee's APPROVED TikTok commissions dated within the month
  socialSecurityDeduction: number;
  socialSecurityWage: number | null; // automatic months only — the month's wage the deduction was computed from
  withholdingTax: number;
  totalPay: number;
}

export interface OfficeEmployeeInput {
  id: string;
  name: string;
  position: string | null;
  salary: number;
  hireDate: Date | null;
  resignDate: Date | null;
  // Freelance office worker — same monthly pay cycle as everyone else, but
  // subject to the 3% withholding tax a formal employee isn't (ภงด.3 vs ภงด.1).
  isFreelance: boolean;
  // Manager-typed flat baht amount, once a month — no Period 1/Period 2 split
  // to divide it across, unlike branch/factory.
  socialSecurityEnabled: boolean;
  socialSecurityAmount: number | null;
  // Flat monthly allowance (transport/travel etc.) from the employee record.
  otherIncomeAmount: number | null;
}

export interface ComputeOfficePayrollParams {
  monthDates: Date[];
  employees: OfficeEmployeeInput[];
  adjustments: AdjustmentMap;
  // employeeId -> sum of APPROVED TiktokCommission rows dated within the month.
  tiktokCommissionByEmployee: Map<string, number>;
  // ภาษีที่ตั้งเองทั้งเดือนจากหน้าภงด.1 — ออฟฟิสมีรอบเดียวต่อเดือน จึงหักทั้งก้อนในรอบนี้เลย.
  taxOverrideById?: Map<string, number>;
  // เดือนที่ใช้ประกันสังคมอัตโนมัติ — ออฟฟิสมีรอบเดียว ใช้แค่ ขาด/ลา/สาย ใน adjustments ของเดือนนี้
  autoSocialSecurity?: boolean;
}

/** OFFICE has no period split and no shift schedule — basePay is calendar-day
 * proration over a flat 30-day month, otPay is the manual OT ledger sum.
 * Deductions: a manager-typed flat social security amount (optional, like
 * branch/factory), and 3% withholding tax for freelance workers only.
 * Approved TikTok commission is additive, same as otherIncomeAmount — it's
 * real earned pay once someone has vouched for it, unapproved rows never
 * reach here at all (the caller only sums approvedAt-not-null rows). */
export function computeOfficePayrollRows(params: ComputeOfficePayrollParams): OfficePayrollRow[] {
  const { monthDates, employees, adjustments, tiktokCommissionByEmployee } = params;
  return employees.map((e) => {
    let paidCalendarDays = 0;
    for (const d of monthDates) {
      if (!withinEmployment(d, e.hireDate, e.resignDate)) continue;
      paidCalendarDays++;
    }

    // A fully-employed month is always exactly 30/30 of salary no matter its
    // real calendar length (31-day months never overpay, February never
    // underpays); partial employment prorates within the month.
    const paidStandardDays = standardPaidDays(paidCalendarDays, monthDates.length, STANDARD_MONTH_DAYS);
    const basePay = e.salary * (paidStandardDays / STANDARD_MONTH_DAYS);
    const adj = adjustments.get(e.id);
    const otPay = adj?.otAmount ?? 0;
    const holidayPay = adj?.holidayAmount ?? 0;
    const transportPay = adj?.transportPay ?? 0;
    const adjustmentDeduction = adj?.deductionAmount ?? 0;
    const advanceAmount = adj?.advanceAmount ?? 0;
    const leaveDays = adj?.leaveCount ?? 0;
    // Kept exactly as before (basePay + otPay only) — broadening this to the
    // new ledger types would change real freelance withholding amounts, which
    // nobody asked for here.
    const withholdingTax = withholdingWithOverride(e.isFreelance ? (basePay + otPay) * 0.03 : 0, params.taxOverrideById?.get(e.id), true, 0);
    let socialSecurityDeduction = e.socialSecurityEnabled ? roundMoney(Math.min(e.socialSecurityAmount ?? 0, SOCIAL_SECURITY_MONTHLY_CAP)) : 0;
    let socialSecurityWage: number | null = null;
    if (params.autoSocialSecurity) {
      const result = autoSocialSecurity({
        enabled: e.socialSecurityEnabled,
        isMonthEndPeriod: true,
        rangeEnd: monthDates[monthDates.length - 1],
        basePayThisPeriod: basePay,
        earlierBasePayThisMonth: 0,
        monthUnpaidLeave: adj?.unpaidLeaveAmount ?? 0,
        periodUnpaidLeave: adj?.unpaidLeaveAmount ?? 0,
        alreadyThisMonth: 0,
      });
      socialSecurityDeduction = result.deduction;
      socialSecurityWage = result.wage;
    }
    const otherIncomeAmount = roundMoney((e.otherIncomeAmount ?? 0) + (adj?.otherIncomeAmount ?? 0));
    const tiktokCommission = roundMoney(tiktokCommissionByEmployee.get(e.id) ?? 0);
    const totalPay =
      basePay + otPay + holidayPay + transportPay + otherIncomeAmount + tiktokCommission - adjustmentDeduction - socialSecurityDeduction - withholdingTax;

    return {
      id: e.id,
      name: e.name,
      position: e.position,
      salary: e.salary,
      paidCalendarDays: paidStandardDays,
      leaveDays,
      basePay: roundMoney(basePay),
      otPay: roundMoney(otPay),
      holidayPay: roundMoney(holidayPay),
      transportPay: roundMoney(transportPay),
      otherIncomeAmount,
      adjustmentDeduction: roundMoney(adjustmentDeduction),
      advanceAmount: roundMoney(advanceAmount),
      tiktokCommission,
      socialSecurityDeduction,
      socialSecurityWage,
      withholdingTax: roundMoney(withholdingTax),
      totalPay: roundMoney(totalPay),
    };
  });
}
