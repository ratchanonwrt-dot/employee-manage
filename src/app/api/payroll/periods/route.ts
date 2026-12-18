import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfWeek, datesOfMonth, OT_RATE_PER_DAY, dateKey } from "@/lib/shiftCoverage";
import {
  computeBranchPayrollRows,
  buildUtilityShares,
  computePtWeeklyPayrollRows,
  derivePeriodDates,
  buildAdjustmentMap,
  selectAdjustmentRowsForPeriod,
  fieldValueAsOfRangeEnd,
  type WeeklyPatternMap,
  type OverrideMap,
  type AdjustmentMap,
} from "@/lib/payrollCalc";
import { loadPostRangeChangeLogs } from "@/lib/salaryAsOf";
import { loadPtSocialSecurityAlreadyThisMonth } from "@/lib/ptSocialSecurity";
import { loadPeriod1SocialSecurity, loadAutoSocialSecurity } from "@/lib/socialSecurityPeriod1";
import { loadTaxOverrides, loadPeriod1Withholding } from "@/lib/monthlyTaxOverride";
import type { Weekday, ShiftStatus, ShiftLength, PayrollPeriodType } from "@prisma/client";

export async function GET(req: NextRequest) {
  const staff = await requirePermission("report.payroll.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const periodType = req.nextUrl.searchParams.get("periodType") as PayrollPeriodType | null;
  const runs = await prisma.payrollRun.findMany({
    where: periodType ? { periodType } : undefined,
    orderBy: { periodStart: "desc" },
    include: { closedByUser: { select: { name: true } }, _count: { select: { lines: true } } },
  });

  return NextResponse.json({
    runs: runs.map((r) => ({
      id: r.id,
      periodType: r.periodType,
      periodStart: dateKey(r.periodStart),
      periodEnd: dateKey(r.periodEnd),
      payDate: dateKey(r.payDate),
      closedAt: r.closedAt,
      closedByName: r.closedByUser.name,
      employeeCount: r._count.lines,
    })),
  });
}

const periodTypeSchema = z.enum(["BRANCH_PERIOD_1", "BRANCH_PERIOD_2", "PART_TIME_WEEKLY"]);
const postSchema = z.object({
  periodType: periodTypeSchema,
  month: z.string().optional(),
  weekStart: z.string().optional(),
  note: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("payroll.period.close");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const { periodType, month, weekStart, note } = parsed.data;

  let periodStart: Date, periodEnd: Date, payDate: Date;
  try {
    ({ periodStart, periodEnd, payDate } = derivePeriodDates(periodType, { month, weekStart }));
  } catch {
    return NextResponse.json({ error: "กรุณาระบุ month หรือ weekStart ให้ตรงกับ periodType" }, { status: 400 });
  }

  // Cross-check gate: every branch with a stake in this period must be confirmed by a
  // Manager before HR can close. For PART_TIME_WEEKLY that's only branches that actually
  // had a PT call-in that week — PT schedules are pure DailyShiftOverride rows (no
  // recurring weekly pattern), so a branch with none genuinely has nothing to confirm and
  // shouldn't block the close. Branch periods keep requiring every active branch, since
  // ROTATING/FIXED staff are scheduled via their recurring weekly pattern and can have a
  // full roster there with zero overrides.
  const [relevantBranches, confirmations] = await Promise.all([
    periodType === "PART_TIME_WEEKLY"
      ? prisma.branch.findMany({
          where: {
            isActive: true,
            id: {
              in: (
                await prisma.dailyShiftOverride.findMany({
                  where: { date: { gte: periodStart, lte: periodEnd }, status: "WORKING", branchId: { not: null }, employee: { employeeType: "PART_TIME" } },
                  select: { branchId: true },
                  distinct: ["branchId"],
                })
              ).map((o) => o.branchId!),
            },
          },
          select: { id: true, name: true },
        })
      : prisma.branch.findMany({ where: { isActive: true }, select: { id: true, name: true } }),
    prisma.branchPeriodConfirmation.findMany({ where: { periodType, periodStart }, select: { branchId: true } }),
  ]);
  const confirmedBranchIds = new Set(confirmations.map((c) => c.branchId));
  const unconfirmedBranches = relevantBranches.filter((b) => !confirmedBranchIds.has(b.id)).map((b) => b.name);
  if (unconfirmedBranches.length > 0) {
    return NextResponse.json({ error: "ยังมีสาขาที่ยังไม่ยืนยันข้อมูล ปิดรอบไม่ได้", unconfirmedBranches }, { status: 409 });
  }

  // Manager sign-off gate: every DailyShiftOverride (schedule/call-ins, branch+PT)
  // and BranchPayrollAdjustment (OT/ขาด/ลา/สาย) in this exact period range must be
  // approved before HR can close — separate from the whole-branch confirmation above.
  const [unapprovedScheduleCount, unapprovedAdjustmentCount] = await Promise.all([
    prisma.dailyShiftOverride.count({ where: { date: { gte: periodStart, lte: periodEnd }, approvedAt: null } }),
    prisma.branchPayrollAdjustment.count({ where: { date: { gte: periodStart, lte: periodEnd }, approvedAt: null } }),
  ]);
  if (unapprovedScheduleCount > 0 || unapprovedAdjustmentCount > 0) {
    return NextResponse.json(
      {
        error: "ยังมีรายการที่ Manager ยังไม่ Approve ปิดรอบไม่ได้",
        unapprovedScheduleCount,
        unapprovedAdjustmentCount,
      },
      { status: 409 }
    );
  }

  let lines: {
    employeeId: string;
    employeeName: string;
    employeeType: "ROTATING" | "FIXED" | "PART_TIME";
    salary: number;
    monthlyWorkDays: number;
    rangeWorkDays: number;
    rangeOffDays: number;
    leaveDays: number;
    otDays: number;
    holidayDays: number;
    halfDays: number;
    basePay: number;
    otPay: number;
    holidayPay: number;
    otherIncomeAmount: number;
    adjustmentDeduction: number;
    advanceAmount?: number;
    transportTotal: number;
    utilityDeduction: number;
    socialSecurityDeduction: number;
    socialSecurityWage?: number | null;
    withholdingTax: number;
    totalPay: number;
  }[];

  if (periodType === "PART_TIME_WEEKLY") {
    const weekDates = datesOfWeek(dateKey(periodStart));
    const [staffList, assignments, overrides] = await Promise.all([
      prisma.employee.findMany({
        where: { isActive: true, employeeType: "PART_TIME" },
        select: {
          id: true,
          name: true,
          employeeType: true,
          salary: true,
          roomId: true,
          hireDate: true,
          resignDate: true,
          socialSecurityEnabled: true,
          socialSecurityByWorkedDays: true,
          socialSecurityAmountPeriod1: true,
          socialSecurityAmountPeriod2: true,
          withholdingTaxEnabled: true,
        },
      }),
      prisma.weeklyShiftAssignment.findMany(),
      prisma.dailyShiftOverride.findMany({ where: { date: { gte: weekDates[0], lte: weekDates[6] } } }),
    ]);
    const weeklyByStaff: WeeklyPatternMap = new Map();
    for (const a of assignments) {
      const m = weeklyByStaff.get(a.employeeId) ?? {};
      m[a.day as Weekday] = { status: a.status as ShiftStatus, branchId: a.branchId, shiftLength: a.shiftLength as ShiftLength };
      weeklyByStaff.set(a.employeeId, m);
    }
    const overrideByKey: OverrideMap = new Map(
      overrides.map((o) => [
        `${o.employeeId}:${dateKey(o.date)}`,
        { status: o.status, branchId: o.branchId, shiftLength: o.shiftLength, specialRateAmount: o.specialRateAmount != null ? Number(o.specialRateAmount) : null },
      ])
    );
    // A rate raise typed after the week already ended (it closes the following
    // Monday or later) must not bounce that week's pay.
    const postRangeLogs = await loadPostRangeChangeLogs("branch", periodEnd);
    const salaryAsOf = fieldValueAsOfRangeEnd(postRangeLogs, periodEnd, "salary");
    const staffInputs = staffList.map((s) => ({
      id: s.id,
      name: s.name,
      employeeType: s.employeeType,
      salary: salaryAsOf.has(s.id) ? (salaryAsOf.get(s.id) ?? 0) : s.salary != null ? Number(s.salary) : 0,
      roomId: s.roomId,
      hireDate: s.hireDate,
      resignDate: s.resignDate,
      socialSecurityEnabled: s.socialSecurityEnabled,
      socialSecurityByWorkedDays: s.socialSecurityByWorkedDays,
      socialSecurityAmountPeriod1: s.socialSecurityAmountPeriod1 != null ? Number(s.socialSecurityAmountPeriod1) : null,
      socialSecurityAmountPeriod2: s.socialSecurityAmountPeriod2 != null ? Number(s.socialSecurityAmountPeriod2) : null,
      withholdingTaxEnabled: s.withholdingTaxEnabled,
    }));
    const socialSecurityAlreadyThisMonthById = await loadPtSocialSecurityAlreadyThisMonth(weekDates);
    const rows = computePtWeeklyPayrollRows({ weekDates, staffList: staffInputs, weeklyByStaff, overrideByKey, socialSecurityAlreadyThisMonthById });
    lines = rows.map((r) => ({
      employeeId: r.id,
      employeeName: r.name,
      employeeType: "PART_TIME",
      salary: r.salary,
      monthlyWorkDays: 0,
      rangeWorkDays: r.rangeWorkDays,
      rangeOffDays: 0,
      leaveDays: 0,
      otDays: 0,
      holidayDays: 0,
      halfDays: r.halfDays,
      basePay: r.basePay,
      otPay: 0,
      holidayPay: 0,
      otherIncomeAmount: 0,
      adjustmentDeduction: 0,
      transportTotal: 0,
      utilityDeduction: 0,
      socialSecurityDeduction: r.socialSecurityDeduction,
      withholdingTax: r.withholdingTax,
      totalPay: r.totalPay,
    }));
  } else {
    if (!month) return NextResponse.json({ error: "กรุณาระบุเดือน" }, { status: 400 });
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
        },
      }),
      prisma.weeklyShiftAssignment.findMany(),
      prisma.dailyShiftOverride.findMany({ where: { date: { gte: first, lte: last } } }),
      prisma.staffRoom.findMany({ include: { occupants: { where: { isActive: true }, select: { id: true } } } }),
      prisma.staffRoomUtilityBill.findMany({ where: { month } }),
      // Whole month — OT only pays out in BRANCH_PERIOD_2 regardless of which
      // half of the month it was recorded in; selectAdjustmentRowsForPeriod
      // below sorts out what actually counts for this specific period.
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
        `${o.employeeId}:${dateKey(o.date)}`,
        { status: o.status, branchId: o.branchId, shiftLength: o.shiftLength, specialRateAmount: o.specialRateAmount != null ? Number(o.specialRateAmount) : null },
      ])
    );
    const relevantAdjustmentRows = selectAdjustmentRowsForPeriod(adjustmentRows, {
      periodType,
      rangeStart: periodStart,
      rangeEnd: periodEnd,
      monthStart: first,
      monthEnd: last,
    });
    const adjustments: AdjustmentMap = buildAdjustmentMap(relevantAdjustmentRows.map((a) => ({ employeeId: a.employeeId, type: a.type, amount: Number(a.amount) })));
    const utilityShares = buildUtilityShares(
      rooms.map((r) => ({ id: r.id, occupantIds: r.occupants.map((o) => o.id), chargeable: true })),
      utilityBills.map((b) => ({ roomId: b.roomId, totalBill: Number(b.totalBill), occupantIds: b.occupantIds }))
    );
    // A raise typed after this period already ended (closing happens days
    // after the period's last day) must not bounce the frozen amounts — pay
    // with the salary/daily-rate as it stood at the period's end.
    const postRangeLogs = await loadPostRangeChangeLogs("branch", periodEnd);
    const salaryAsOf = fieldValueAsOfRangeEnd(postRangeLogs, periodEnd, "salary");
    const dailyRateAsOf = fieldValueAsOfRangeEnd(postRangeLogs, periodEnd, "dailyRateAmount");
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
    }));

    const rows = computeBranchPayrollRows({
      monthDates,
      rangeStart: periodStart,
      rangeEnd: periodEnd,
      staffList: staffInputs,
      weeklyByStaff,
      overrideByKey,
      adjustments,
      utilityShares,
      applyUtilityDeduction: periodType === "BRANCH_PERIOD_2",
      socialSecurityPeriod1ById: periodType === "BRANCH_PERIOD_2" ? await loadPeriod1SocialSecurity("branch", month!) : undefined,
      taxOverrideById: await loadTaxOverrides("branch", month!),
      withholdingPeriod1ById: periodType === "BRANCH_PERIOD_2" ? await loadPeriod1Withholding("branch", month!) : undefined,
      autoSocialSecurity: await loadAutoSocialSecurity("branch", month!, adjustmentRows),
    });
    lines = rows.map((r) => ({
      employeeId: r.id,
      employeeName: r.name,
      employeeType: r.employeeType,
      salary: r.salary,
      monthlyWorkDays: r.monthlyWorkDays,
      rangeWorkDays: r.rangeWorkDays,
      rangeOffDays: r.rangeOffDays,
      leaveDays: r.leaveDays,
      otDays: r.otDays,
      holidayDays: r.holidayDays,
      halfDays: r.halfDays,
      basePay: r.basePay,
      otPay: r.otPay,
      holidayPay: r.holidayPay,
      otherIncomeAmount: r.otherIncomeAmount,
      adjustmentDeduction: r.adjustmentDeduction,
      advanceAmount: r.advanceAmount,
      transportTotal: r.transportPay,
      utilityDeduction: r.utilityDeduction,
      socialSecurityDeduction: r.socialSecurityDeduction,
      socialSecurityWage: r.socialSecurityWage,
      withholdingTax: r.withholdingTax,
      totalPay: r.totalPay,
    }));
  }

  try {
    const run = await prisma.$transaction(async (tx) => {
      const created = await tx.payrollRun.create({
        data: {
          periodType,
          periodStart,
          periodEnd,
          payDate,
          otRate: OT_RATE_PER_DAY,
          closedByUserId: staff.accountId,
          note,
        },
      });
      await tx.payrollRunLine.createMany({
        data: lines.map((l) => ({ ...l, payrollRunId: created.id })),
      });
      return created;
    });
    return NextResponse.json({ ok: true, payrollRunId: run.id });
  } catch (err: unknown) {
    if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
      return NextResponse.json({ error: "ปิดรอบนี้ไปแล้ว" }, { status: 409 });
    }
    throw err;
  }
}
