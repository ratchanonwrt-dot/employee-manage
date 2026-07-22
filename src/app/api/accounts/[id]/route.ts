import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { canManageAccount } from "@/lib/rolePermissions";

const schema = z.object({
  isActive: z.boolean().optional(),
  name: z.string().min(1).optional(),
  email: z.string().email().optional(),
  password: z.string().min(8).optional(),
  role: z.enum(["MANAGER", "HR", "OFFICER"]).optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const target = await prisma.userAccount.findUnique({ where: { id: params.id } });
  if (!target) return NextResponse.json({ error: "ไม่พบบัญชี" }, { status: 404 });

  if (!canManageAccount(staff.isSuperAdmin)) {
    return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  // The super admin is the only account that can manage accounts at all —
  // deactivating themselves would permanently lock everyone out of /accounts.
  if (target.isSuperAdmin && target.id === staff.accountId && parsed.data.isActive === false) {
    return NextResponse.json({ error: "ปิดการใช้งานบัญชี Super Admin ของตัวเองไม่ได้" }, { status: 400 });
  }

  const data: Record<string, unknown> = {};
  if (parsed.data.isActive !== undefined) data.isActive = parsed.data.isActive;
  if (parsed.data.name !== undefined) data.name = parsed.data.name;
  if (parsed.data.email !== undefined) data.email = parsed.data.email;
  if (parsed.data.password) data.passwordHash = await bcrypt.hash(parsed.data.password, 10);
  if (parsed.data.role !== undefined) data.role = parsed.data.role;

  try {
    const updated = await prisma.userAccount.update({ where: { id: params.id }, data });
    return NextResponse.json({ ok: true, account: updated });
  } catch {
    return NextResponse.json({ error: "อีเมลนี้ถูกใช้ไปแล้ว" }, { status: 409 });
  }
}
