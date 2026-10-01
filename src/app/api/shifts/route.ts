import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { requirePermission } from "@/lib/rolePermissions";
import { WEEKDAYS, computeCoverage } from "@/lib/shiftCoverage";
import { isBranchOpenOn } from "@/lib/branchClosure";
import { currentWorkDate } from "@/lib/attendance";

export async function GET() {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const [employees, branches, assignments] = await Promise.all([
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
      orderBy: [{ employeeType: "asc" }, { name: "asc" }],
    }),
    prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    // A resigned employee keeps their weekly rows (history), but they're not
    // working anywhere — counting them showed a branch as "เกิน" with a ghost.
    prisma.weeklyShiftAssignment.findMany({ where: { employee: { isActive: true } } }),
  ]);

  // A branch that hasn't opened yet would otherwise show as short every day.
  const today = currentWorkDate();
  const coverage = Object.fromEntries(
    WEEKDAYS.map((day) => [day, computeCoverage(branches.filter((b) => isBranchOpenOn(b, today)), assignments, day)])
  );

  return NextResponse.json({
    staff: employees.map((e) => ({
      id: e.id,
      name: e.name,
      employeeType: e.employeeType,
      branchId: e.branchId,
      canWorkAlone: e.canWorkAlone,
      allowedBranchIds: e.allowedBranches.map((p) => p.branchId),
    })),
    branches: branches.map((b) => ({ id: b.id, code: b.code, name: b.name, canRotate: b.canRotate })),
    assignments: assignments.map((a) => ({ staffId: a.employeeId, day: a.day, status: a.status, branchId: a.branchId, shiftLength: a.shiftLength })),
    coverage,
  });
}

const postSchema = z.object({
  staffId: z.string(),
  day: z.enum(["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]),
  status: z.enum(["WORKING", "OFF", "AVAILABLE", "NOT_SCHEDULED"]),
  branchId: z.string().nullable().optional(),
  shiftLength: z.enum(["FULL_DAY", "HALF_DAY"]).optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("shift.edit");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const target = await prisma.employee.findUnique({ where: { id: parsed.data.staffId } });
  if (!target) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });
  // Part-time staff no longer get a recurring weekly pattern — every day is a
  // deliberate add via the "จัดกะพนักงาน Part-time" page instead, so a leftover
  // weekly row never silently locks someone into a shift nobody explicitly booked.
  if (target.employeeType === "PART_TIME") {
    return NextResponse.json({ error: "พนักงาน Part-time ไม่ใช้ตารางเวรประจำสัปดาห์ — ใช้หน้า \"จัดกะพนักงาน Part-time\" แทน" }, { status: 400 });
  }

  if (parsed.data.status === "WORKING" && !parsed.data.branchId) {
    return NextResponse.json({ error: "กรุณาเลือกสาขา" }, { status: 400 });
  }
  const branchId = parsed.data.status === "WORKING" ? parsed.data.branchId! : null;
  const shiftLength = parsed.data.status === "WORKING" ? (parsed.data.shiftLength ?? "FULL_DAY") : "FULL_DAY";
  if (shiftLength === "HALF_DAY") {
    return NextResponse.json({ error: "กะครึ่งวันใช้ได้เฉพาะพนักงาน Part-time" }, { status: 400 });
  }

  if (branchId) {
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) return NextResponse.json({ error: "ไม่พบสาขา" }, { status: 404 });
    if (!branch.isActive) return NextResponse.json({ error: "สาขานี้ปิดแล้ว" }, { status: 400 });
    // FIXED: home branch or their allowed list.
    // ROTATING: any canRotate branch, their home, or a branch they're named at
    // (HR can let specific หอ staff into a branch that doesn't take rotating staff).
    if (target.employeeType === "FIXED" && branchId !== target.branchId) {
      const allowed = await prisma.employeeAllowedBranch.findUnique({
        where: { employeeId_branchId: { employeeId: target.id, branchId } },
      });
      if (!allowed) {
        return NextResponse.json({ error: "พนักงานอยู่เอง (ตายตัว)ไม่ได้กำหนดให้ไปสาขานี้" }, { status: 400 });
      }
    }
    if (target.employeeType === "ROTATING" && !branch.canRotate && branchId !== target.branchId) {
      const named = await prisma.employeeAllowedBranch.findUnique({
        where: { employeeId_branchId: { employeeId: target.id, branchId } },
      });
      if (!named) {
        return NextResponse.json({ error: "สาขานี้เดินทางด้วยรถไฟไม่ได้ — พนักงานหอไปได้เฉพาะคนที่ระบุชื่อไว้ที่สาขา" }, { status: 400 });
      }
    }
  }

  const assignment = await prisma.weeklyShiftAssignment.upsert({
    where: { employeeId_day: { employeeId: parsed.data.staffId, day: parsed.data.day } },
    create: { employeeId: parsed.data.staffId, day: parsed.data.day, status: parsed.data.status, branchId, shiftLength },
    update: { status: parsed.data.status, branchId, shiftLength },
  });

  return NextResponse.json({ ok: true, assignment });
}
