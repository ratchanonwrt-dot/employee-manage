import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { getWeekday, computeCoverage, resolveForDate } from "@/lib/shiftCoverage";
import type { Weekday, ShiftStatus } from "@prisma/client";

function parseDate(dateStr: string | null) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export async function GET(req: NextRequest) {
  const staff = await requireStaff(["SUPER_ADMIN", "BRANCH_MANAGER"]);
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const date = parseDate(req.nextUrl.searchParams.get("date"));
  if (!date) return NextResponse.json({ error: "วันที่ไม่ถูกต้อง" }, { status: 400 });
  const weekday = getWeekday(date);

  const [staffList, branches, assignments, overrides] = await Promise.all([
    prisma.staffUser.findMany({
      where: { isActive: true },
      select: { id: true, name: true, employeeType: true, branchId: true, canWorkAlone: true },
      orderBy: { name: "asc" },
    }),
    prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    prisma.weeklyShiftAssignment.findMany(),
    prisma.dailyShiftOverride.findMany({ where: { date } }),
  ]);

  const overrideByStaff = new Map(overrides.map((o) => [o.staffId, o]));
  const weeklyByStaff = new Map<string, Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null }>>>();
  for (const a of assignments) {
    const m = weeklyByStaff.get(a.staffId) ?? {};
    m[a.day] = { status: a.status, branchId: a.branchId };
    weeklyByStaff.set(a.staffId, m);
  }

  const resolved = staffList.map((s) => {
    const r = resolveForDate(date, weeklyByStaff.get(s.id) ?? {}, overrideByStaff.get(s.id) ?? null);
    return { ...s, status: r.status, workBranchId: r.branchId, fromOverride: r.fromOverride };
  });

  const coverage = computeCoverage(
    branches,
    resolved.map((r) => ({ status: r.status, branchId: r.workBranchId })),
    weekday
  );

  const branchName = new Map(branches.map((b) => [b.id, b.name]));

  return NextResponse.json({
    date: date.toISOString().slice(0, 10),
    weekday,
    coverage,
    staff: resolved.map((r) => ({
      id: r.id,
      name: r.name,
      employeeType: r.employeeType,
      status: r.status,
      branchName: r.workBranchId ? (branchName.get(r.workBranchId) ?? null) : null,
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
  note: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requireStaff(["SUPER_ADMIN", "BRANCH_MANAGER"]);
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const target = await prisma.staffUser.findUnique({ where: { id: parsed.data.staffId } });
  if (!target) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });
  if (staff.role === "BRANCH_MANAGER" && target.branchId !== staff.branchId) {
    return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });
  }

  if (parsed.data.status === "WORKING" && !parsed.data.branchId) {
    return NextResponse.json({ error: "กรุณาเลือกสาขา" }, { status: 400 });
  }
  const branchId = parsed.data.status === "WORKING" ? parsed.data.branchId! : null;
  const date = parseDate(parsed.data.date)!;

  const override = await prisma.dailyShiftOverride.upsert({
    where: { staffId_date: { staffId: parsed.data.staffId, date } },
    create: {
      staffId: parsed.data.staffId,
      date,
      status: parsed.data.status,
      branchId,
      note: parsed.data.note,
      recordedByStaffId: staff.staffId,
    },
    update: {
      status: parsed.data.status,
      branchId,
      note: parsed.data.note,
      recordedByStaffId: staff.staffId,
    },
  });

  return NextResponse.json({ ok: true, override });
}
