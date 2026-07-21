import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";

const schema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(["SUPER_ADMIN", "BRANCH_MANAGER"]),
  branchId: z.string().optional(),
  employeeType: z.enum(["ROTATING", "FIXED", "PART_TIME"]).optional(),
  canWorkAlone: z.boolean().optional(),
  hasOwnVehicle: z.boolean().optional(),
  salary: z.number().min(0).nullable().optional(),
  transportPerTrip: z.number().min(0).nullable().optional(),
  minDaysOffPerMonth: z.number().int().min(0).max(31).optional(),
  notes: z.string().optional(),
  ptAllowedBranchIds: z.array(z.string()).optional(), // PART_TIME only: branches this person can work at
});

export async function POST(req: NextRequest) {
  const staff = await requireStaff(["SUPER_ADMIN"]);
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  if (parsed.data.role !== "SUPER_ADMIN" && !parsed.data.branchId) {
    return NextResponse.json({ error: "กรุณาเลือกสาขา" }, { status: 400 });
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);

  try {
    const created = await prisma.staffUser.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash,
        role: parsed.data.role,
        branchId: parsed.data.role === "SUPER_ADMIN" ? null : parsed.data.branchId,
        employeeType: parsed.data.employeeType ?? "ROTATING",
        canWorkAlone: parsed.data.canWorkAlone ?? false,
        hasOwnVehicle: parsed.data.hasOwnVehicle ?? false,
        salary: parsed.data.salary ?? undefined,
        transportPerTrip: parsed.data.transportPerTrip ?? undefined,
        minDaysOffPerMonth: parsed.data.minDaysOffPerMonth ?? 4,
        notes: parsed.data.notes,
      },
    });
    if (parsed.data.employeeType === "PART_TIME" && parsed.data.ptAllowedBranchIds?.length) {
      await prisma.ptAllowedBranch.createMany({
        data: parsed.data.ptAllowedBranchIds.map((branchId) => ({ staffId: created.id, branchId })),
        skipDuplicates: true,
      });
    }
    return NextResponse.json({ ok: true, staffId: created.id });
  } catch {
    return NextResponse.json({ error: "อีเมลนี้ถูกใช้ไปแล้ว" }, { status: 409 });
  }
}
