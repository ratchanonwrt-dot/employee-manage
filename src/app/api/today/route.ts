import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isBranchClosedOn, isBranchOpenOn } from "@/lib/branchClosure";
import { formatDate } from "@/lib/dateFormat";
import { requireStaff } from "@/lib/requireStaff";
import { requirePermission } from "@/lib/rolePermissions";
import { getWeekday, computeCoverage, resolveForDate } from "@/lib/shiftCoverage";
import type { Weekday, ShiftStatus, ShiftLength } from "@prisma/client";

function parseDate(dateStr: string | null) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export async function GET(req: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const date = parseDate(req.nextUrl.searchParams.get("date"));
  if (!date) return NextResponse.json({ error: "วันที่ไม่ถูกต้อง" }, { status: 400 });
  const weekday = getWeekday(date);

  const [employees, branches, assignments, overrides] = await Promise.all([
    prisma.employee.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        employeeType: true,
        branchId: true,
        canWorkAlone: true,
        allowedBranches: { select: { branchId: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    prisma.weeklyShiftAssignment.findMany(),
    prisma.dailyShiftOverride.findMany({ where: { date } }),
  ]);

  const overrideByEmployee = new Map(overrides.map((o) => [o.employeeId, o]));
  const weeklyByEmployee = new Map<string, Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null; shiftLength: ShiftLength }>>>();
  for (const a of assignments) {
    const m = weeklyByEmployee.get(a.employeeId) ?? {};
    m[a.day] = { status: a.status, branchId: a.branchId, shiftLength: a.shiftLength };
    weeklyByEmployee.set(a.employeeId, m);
  }

  const resolved = employees.map((e) => {
    const r = resolveForDate(date, weeklyByEmployee.get(e.id) ?? {}, overrideByEmployee.get(e.id) ?? null);
    return { ...e, status: r.status, workBranchId: r.branchId, shiftLength: r.shiftLength, fromOverride: r.fromOverride };
  });

  const coverage = computeCoverage(
    branches.filter((b) => isBranchOpenOn(b, date)),
    resolved.map((r) => ({ status: r.status, branchId: r.workBranchId })),
    weekday
  );

  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  const branchById = new Map(branches.map((b) => [b.id, b]));

  // For each short-staffed branch: who's free today (OFF/AVAILABLE) and could be sent there —
  // ROTATING can go to any canRotate branch; everyone can go to their home or
  // a branch they're named at (allowed list).
  const canCover = (e: (typeof resolved)[number], branchId: string) => {
    if (e.branchId === branchId) return true;
    if (e.employeeType === "ROTATING" && branchById.get(branchId)?.canRotate) return true;
    return e.allowedBranches.some((a) => a.branchId === branchId);
  };
  const free = resolved.filter((r) => r.status === "OFF" || r.status === "AVAILABLE");
  const coverageWithCandidates = coverage.map((c) => ({
    ...c,
    candidates: c.shortage > 0 ? free.filter((e) => canCover(e, c.branchId)).map((e) => e.name) : [],
  }));

  return NextResponse.json({
    date: date.toISOString().slice(0, 10),
    weekday,
    coverage: coverageWithCandidates,
    staff: resolved.map((r) => ({
      id: r.id,
      name: r.name,
      employeeType: r.employeeType,
      status: r.status,
      branchId: r.workBranchId,
      branchName: r.workBranchId ? (branchName.get(r.workBranchId) ?? null) : null,
      shiftLength: r.shiftLength,
      fromOverride: r.fromOverride,
    })),
    available: resolved.filter((r) => r.status === "AVAILABLE").map((r) => r.name),
    off: resolved.filter((r) => r.status === "OFF").map((r) => r.name),
    branches: branches.map((b) => ({ id: b.id, code: b.code, name: b.name, canRotate: b.canRotate })),
  });
}

const postSchema = z.object({
  staffId: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["WORKING", "OFF", "AVAILABLE", "NOT_SCHEDULED"]),
  branchId: z.string().nullable().optional(),
  shiftLength: z.enum(["FULL_DAY", "HALF_DAY"]).optional(),
  note: z.string().optional(),
  // One-off urgent-call-in pay override for Part-time — replaces the normal
  // salary/HALF_DAY_RATE math for this exact day when set.
  specialRateAmount: z.number().min(0).optional(),
  specialRateHours: z.number().min(0).max(24).optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("today.override.edit");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const target = await prisma.employee.findUnique({ where: { id: parsed.data.staffId } });
  if (!target) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });

  if (parsed.data.status === "WORKING" && !parsed.data.branchId) {
    return NextResponse.json({ error: "กรุณาเลือกสาขา" }, { status: 400 });
  }
  const branchId = parsed.data.status === "WORKING" ? parsed.data.branchId! : null;
  if (branchId) {
    const branch = await prisma.branch.findUnique({ where: { id: branchId }, select: { opensFrom: true, closedFrom: true } });
    if (!branch) return NextResponse.json({ error: "ไม่พบสาขา" }, { status: 404 });
    // The branch is still isActive before it opens / before a scheduled close,
    // but a shift outside those days would be a shift at a shop that isn't there.
    const day = parseDate(parsed.data.date)!;
    if (isBranchClosedOn(branch, day)) {
      return NextResponse.json({ error: `สาขานี้ปิดตั้งแต่ ${formatDate(branch.closedFrom)} — ลงเวรวันนี้ไม่ได้` }, { status: 400 });
    }
    if (!isBranchOpenOn(branch, day)) {
      return NextResponse.json({ error: `สาขานี้จะเปิดวันที่ ${formatDate(branch.opensFrom)} — ลงเวรก่อนวันเปิดไม่ได้` }, { status: 400 });
    }
  }
  const shiftLength = parsed.data.status === "WORKING" ? (parsed.data.shiftLength ?? "FULL_DAY") : "FULL_DAY";
  if (shiftLength === "HALF_DAY" && target.employeeType !== "PART_TIME") {
    return NextResponse.json({ error: "กะครึ่งวันใช้ได้เฉพาะพนักงาน Part-time" }, { status: 400 });
  }
  if (parsed.data.specialRateAmount != null && target.employeeType !== "PART_TIME") {
    return NextResponse.json({ error: "เรทพิเศษใช้ได้เฉพาะพนักงาน Part-time" }, { status: 400 });
  }
  const specialRateAmount = parsed.data.status === "WORKING" ? (parsed.data.specialRateAmount ?? null) : null;
  const specialRateHours = parsed.data.status === "WORKING" ? (parsed.data.specialRateHours ?? null) : null;
  const date = parseDate(parsed.data.date)!;

  const override = await prisma.dailyShiftOverride.upsert({
    where: { employeeId_date: { employeeId: parsed.data.staffId, date } },
    create: {
      employeeId: parsed.data.staffId,
      date,
      status: parsed.data.status,
      branchId,
      shiftLength,
      specialRateAmount,
      specialRateHours,
      note: parsed.data.note,
      recordedByUserId: staff.accountId,
    },
    update: {
      status: parsed.data.status,
      branchId,
      shiftLength,
      specialRateAmount,
      specialRateHours,
      note: parsed.data.note,
      recordedByUserId: staff.accountId,
    },
  });

  return NextResponse.json({ ok: true, override });
}
