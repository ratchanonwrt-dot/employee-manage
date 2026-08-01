import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfWeek, datesOfMonth, OT_RATE_PER_DAY, dateKey } from "@/lib/shiftCoverage";
import {
  computeBranchPayrollRows,
  computePtWeeklyPayrollRows,
  estimateTransportAdvance,
  derivePeriodDates,
  nextMonthStr,
  type WeeklyPatternMap,
  type OverrideMap,
} from "@/lib/payrollCalc";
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

  // Cross-check gate: every active branch must be confirmed by a Manager before HR can close.
  const [activeBranches, confirmations] = await Promise.all([
    prisma.branch.findMany({ where: { isActive: true }, select: { id: true, name: true } }),
    prisma.branchPeriodConfirmation.findMany({ where: { periodType, periodStart }, select: { branchId: true } }),
  ]);
  const confirmedBranchIds = new Set(confirmations.map((c) => c.branchId));
  const unconfirmedBranches = activeBranches.filter((b) => !confirmedBranchIds.has(b.id)).map((b) => b.name);
  if (unconfirmedBranches.length > 0) {
    return NextResponse.json({ error: "ยังมีสาขาที่ยังไม่ยืนยันข้อมูล ปิดรอบไม่ได้", unconfirmedBranches }, { status: 409 });
  }

  let lines: {
    employeeId: string;
    employeeName: string;
    employeeType: "ROTATING" | "FIXED" | "PART_TIME";
    salary: number;
    monthlyWorkDays: number;
    rangeWorkDays: number;
    rangeOffDays: number;
    otDays: number;
    halfDays: number;
    basePay: number;
    otPay: number;
    transportTotal: number;
    utilityDeduction: number;
    totalPay: number;
  }[];
  let transportAdvanceMonth: string | null = null;

  if (periodType === "PART_TIME_WEEKLY") {
    const weekDates = datesOfWeek(dateKey(periodStart));
    const [staffList, assignments, overrides] = await Promise.all([
      prisma.employee.findMany({
        where: { isActive: true, employeeType: "PART_TIME" },
        select: { id: true, name: true, employeeType: true, salary: true, roomId: true },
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
    const overrideByKey: OverrideMap = new Map(overrides.map((o) => [`${o.employeeId}:${dateKey(o.date)}`, { status: o.status, branchId: o.branchId, shiftLength: o.shiftLength }]));
    const staffInputs = staffList.map((s) => ({ id: s.id, name: s.name, employeeType: s.employeeType, salary: s.salary != null ? Number(s.salary) : 0, roomId: s.roomId }));
    const rows = computePtWeeklyPayrollRows({ weekDates, staffList: staffInputs, weeklyByStaff, overrideByKey });
    lines = rows.map((r) => ({
      employeeId: r.id,
      employeeName: r.name,
      employeeType: "PART_TIME",
      salary: r.salary,
      monthlyWorkDays: 0,
      rangeWorkDays: r.rangeWorkDays,
      rangeOffDays: 0,
      otDays: 0,
      halfDays: r.halfDays,
      basePay: r.basePay,
      otPay: 0,
      transportTotal: 0,
      utilityDeduction: 0,
      totalPay: r.totalPay,
    }));
  } else {
    if (!month) return NextResponse.json({ error: "กรุณาระบุเดือน" }, { status: 400 });
    const monthDates = datesOfMonth(month);
    const first = monthDates[0];
    const last = monthDates[monthDates.length - 1];
    const [staffList, branches, assignments, overrides, rooms, utilityBills] = await Promise.all([
      prisma.employee.findMany({
        where: { isActive: true },
        select: { id: true, name: true, employeeType: true, salary: true, roomId: true },
      }),
      prisma.branch.findMany({ where: { isActive: true } }),
      prisma.weeklyShiftAssignment.findMany(),
      prisma.dailyShiftOverride.findMany({ where: { date: { gte: first, lte: last } } }),
      prisma.staffRoom.findMany({ include: { occupants: { where: { isActive: true }, select: { id: true } } } }),
      prisma.staffRoomUtilityBill.findMany({ where: { month } }),
    ]);
    const weeklyByStaff: WeeklyPatternMap = new Map();
    for (const a of assignments) {
      const m = weeklyByStaff.get(a.employeeId) ?? {};
      m[a.day as Weekday] = { status: a.status as ShiftStatus, branchId: a.branchId, shiftLength: a.shiftLength as ShiftLength };
      weeklyByStaff.set(a.employeeId, m);
    }
    const overrideByKey: OverrideMap = new Map(overrides.map((o) => [`${o.employeeId}:${dateKey(o.date)}`, { status: o.status, branchId: o.branchId, shiftLength: o.shiftLength }]));
    const branchById = new Map(branches.map((b) => [b.id, { id: b.id, transportPerTrip: b.transportPerTrip != null ? Number(b.transportPerTrip) : null }]));
    const roomById = new Map(rooms.map((r) => [r.id, { id: r.id, occupantCount: r.occupants.length }]));
    const billByRoomId = new Map(utilityBills.map((b) => [b.roomId, { totalBill: Number(b.totalBill) }]));
    const staffInputs = staffList.map((s) => ({ id: s.id, name: s.name, employeeType: s.employeeType, salary: s.salary != null ? Number(s.salary) : 0, roomId: s.roomId }));

    const transportMode =
      periodType === "BRANCH_PERIOD_1"
        ? ({ kind: "zero" } as const)
        : (() => {
            transportAdvanceMonth = nextMonthStr(month);
            const amounts = estimateTransportAdvance({ targetMonthDates: datesOfMonth(transportAdvanceMonth), staffList: staffInputs, weeklyByStaff, branchById });
            return { kind: "advance", amounts } as const;
          })();

    const rows = computeBranchPayrollRows({
      monthDates,
      rangeStart: periodStart,
      rangeEnd: periodEnd,
      staffList: staffInputs,
      weeklyByStaff,
      overrideByKey,
      roomById,
      billByRoomId,
      transportMode,
      applyUtilityDeduction: periodType === "BRANCH_PERIOD_2",
    });
    lines = rows.map((r) => ({
      employeeId: r.id,
      employeeName: r.name,
      employeeType: r.employeeType,
      salary: r.salary,
      monthlyWorkDays: r.monthlyWorkDays,
      rangeWorkDays: r.rangeWorkDays,
      rangeOffDays: r.rangeOffDays,
      otDays: r.otDays,
      halfDays: r.halfDays,
      basePay: r.basePay,
      otPay: r.otPay,
      transportTotal: r.transportTotal,
      utilityDeduction: r.utilityDeduction,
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
          transportAdvanceMonth,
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
