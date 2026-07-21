import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { WEEKDAYS, computeCoverage } from "@/lib/shiftCoverage";

export async function GET() {
  const staff = await requireStaff(["SUPER_ADMIN", "BRANCH_MANAGER"]);
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const [staffList, branches, assignments] = await Promise.all([
    prisma.staffUser.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        employeeType: true,
        branchId: true,
        canWorkAlone: true,
        ptAllowedBranches: { select: { branchId: true } },
      },
      orderBy: [{ employeeType: "asc" }, { name: "asc" }],
    }),
    prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    prisma.weeklyShiftAssignment.findMany(),
  ]);

  const coverage = Object.fromEntries(
    WEEKDAYS.map((day) => [day, computeCoverage(branches, assignments, day)])
  );

  return NextResponse.json({
    staff: staffList.map((s) => ({
      id: s.id,
      name: s.name,
      employeeType: s.employeeType,
      branchId: s.branchId,
      canWorkAlone: s.canWorkAlone,
      ptAllowedBranchIds: s.ptAllowedBranches.map((p) => p.branchId),
    })),
    branches: branches.map((b) => ({ id: b.id, code: b.code, name: b.name, canRotate: b.canRotate })),
    assignments: assignments.map((a) => ({ staffId: a.staffId, day: a.day, status: a.status, branchId: a.branchId })),
    coverage,
  });
}

const postSchema = z.object({
  staffId: z.string(),
  day: z.enum(["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]),
  status: z.enum(["WORKING", "OFF", "AVAILABLE", "NOT_SCHEDULED"]),
  branchId: z.string().nullable().optional(),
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

  if (branchId) {
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) return NextResponse.json({ error: "ไม่พบสาขา" }, { status: 404 });
    // FIXED: home branch only. PART_TIME: home branch or their allowed list.
    // ROTATING: any canRotate branch (or their home).
    if (target.employeeType === "FIXED" && branchId !== target.branchId) {
      return NextResponse.json({ error: "พนักงานอยู่เอง (ตายตัว) ลงได้เฉพาะสาขาประจำ" }, { status: 400 });
    }
    if (target.employeeType === "PART_TIME" && branchId !== target.branchId) {
      const allowed = await prisma.ptAllowedBranch.findUnique({
        where: { staffId_branchId: { staffId: target.id, branchId } },
      });
      if (!allowed) return NextResponse.json({ error: "Part-time คนนี้ไม่ได้กำหนดให้ไปสาขานี้" }, { status: 400 });
    }
    if (target.employeeType === "ROTATING" && !branch.canRotate && branchId !== target.branchId) {
      return NextResponse.json({ error: "สาขานี้ไม่รับพนักงานสลับ" }, { status: 400 });
    }
  }

  const assignment = await prisma.weeklyShiftAssignment.upsert({
    where: { staffId_day: { staffId: parsed.data.staffId, day: parsed.data.day } },
    create: { staffId: parsed.data.staffId, day: parsed.data.day, status: parsed.data.status, branchId },
    update: { status: parsed.data.status, branchId },
  });

  return NextResponse.json({ ok: true, assignment });
}
