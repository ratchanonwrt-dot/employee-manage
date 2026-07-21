import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";

const schema = z.object({
  isActive: z.boolean().optional(),
  name: z.string().min(1).optional(),
  email: z.string().email().optional(),
  password: z.string().min(8).optional(),
  role: z.enum(["SUPER_ADMIN", "BRANCH_MANAGER"]).optional(),
  branchId: z.string().optional(),
  employeeType: z.enum(["ROTATING", "FIXED", "PART_TIME"]).optional(),
  canWorkAlone: z.boolean().optional(),
  hasOwnVehicle: z.boolean().optional(),
  salary: z.number().min(0).nullable().optional(),
  transportPerTrip: z.number().min(0).nullable().optional(),
  minDaysOffPerMonth: z.number().int().min(0).max(31).optional(),
  notes: z.string().nullable().optional(),
  ptAllowedBranchIds: z.array(z.string()).optional(), // PART_TIME only: replaces the whole set
});

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaff(["SUPER_ADMIN", "BRANCH_MANAGER"]);
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const target = await prisma.staffUser.findUnique({ where: { id: params.id } });
  if (!target) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });
  if (staff.role === "BRANCH_MANAGER" && target.branchId !== staff.branchId) {
    return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  // Branch managers can't promote to HR (SUPER_ADMIN) or move staff to another branch.
  if (staff.role === "BRANCH_MANAGER") {
    if (parsed.data.role && parsed.data.role !== "BRANCH_MANAGER") {
      return NextResponse.json({ error: "ผู้จัดการสาขาแก้บทบาทไม่ได้" }, { status: 403 });
    }
    if (parsed.data.branchId && parsed.data.branchId !== staff.branchId) {
      return NextResponse.json({ error: "ผู้จัดการสาขาย้ายสาขาให้พนักงานไม่ได้" }, { status: 403 });
    }
  }

  const role = parsed.data.role ?? target.role;
  if (role !== "SUPER_ADMIN" && !parsed.data.branchId && !target.branchId) {
    return NextResponse.json({ error: "กรุณาเลือกสาขา" }, { status: 400 });
  }

  const data: Record<string, unknown> = {};
  if (parsed.data.isActive !== undefined) data.isActive = parsed.data.isActive;
  if (parsed.data.name !== undefined) data.name = parsed.data.name;
  if (parsed.data.email !== undefined) data.email = parsed.data.email;
  if (parsed.data.password) data.passwordHash = await bcrypt.hash(parsed.data.password, 10);
  if (parsed.data.employeeType !== undefined) data.employeeType = parsed.data.employeeType;
  if (parsed.data.canWorkAlone !== undefined) data.canWorkAlone = parsed.data.canWorkAlone;
  if (parsed.data.hasOwnVehicle !== undefined) data.hasOwnVehicle = parsed.data.hasOwnVehicle;
  if (parsed.data.salary !== undefined) data.salary = parsed.data.salary;
  if (parsed.data.transportPerTrip !== undefined) data.transportPerTrip = parsed.data.transportPerTrip;
  if (parsed.data.minDaysOffPerMonth !== undefined) data.minDaysOffPerMonth = parsed.data.minDaysOffPerMonth;
  if (parsed.data.notes !== undefined) data.notes = parsed.data.notes;
  if (parsed.data.role !== undefined) {
    data.role = parsed.data.role;
    data.branchId = parsed.data.role === "SUPER_ADMIN" ? null : (parsed.data.branchId ?? target.branchId);
  } else if (parsed.data.branchId !== undefined) {
    data.branchId = parsed.data.branchId;
  }

  const isBranchTransfer = "branchId" in data && data.branchId !== target.branchId;

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.staffUser.update({ where: { id: params.id }, data });
      if (isBranchTransfer) {
        await tx.staffTransferLog.create({
          data: {
            staffId: params.id,
            fromBranchId: target.branchId,
            toBranchId: data.branchId as string | null,
            changedByStaffId: staff.staffId,
          },
        });
      }
      if (parsed.data.ptAllowedBranchIds !== undefined) {
        await tx.ptAllowedBranch.deleteMany({ where: { staffId: params.id } });
        if (parsed.data.ptAllowedBranchIds.length) {
          await tx.ptAllowedBranch.createMany({
            data: parsed.data.ptAllowedBranchIds.map((branchId) => ({ staffId: params.id, branchId })),
            skipDuplicates: true,
          });
        }
      }
      return result;
    });
    return NextResponse.json({ ok: true, staff: updated });
  } catch {
    return NextResponse.json({ error: "อีเมลนี้ถูกใช้ไปแล้ว" }, { status: 409 });
  }
}
