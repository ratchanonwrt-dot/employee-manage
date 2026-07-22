import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { canAccessAccounts, canManageAccount } from "@/lib/rolePermissions";

const schema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(["MANAGER", "HR", "OFFICER"]),
});

export async function GET() {
  const staff = await requireStaff();
  if (!staff || !canAccessAccounts(staff.role)) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const accounts = await prisma.userAccount.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ accounts });
}

export async function POST(req: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  if (!canManageAccount(staff.role, parsed.data.role)) {
    return NextResponse.json({ error: "ไม่มีสิทธิ์สร้างบัญชีระดับนี้" }, { status: 403 });
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);

  try {
    const created = await prisma.userAccount.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash,
        role: parsed.data.role,
      },
    });
    return NextResponse.json({ ok: true, accountId: created.id });
  } catch {
    return NextResponse.json({ error: "อีเมลนี้ถูกใช้ไปแล้ว" }, { status: 409 });
  }
}
