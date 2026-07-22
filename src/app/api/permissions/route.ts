import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { canEditPermissionMatrix, ALL_ROLES } from "@/lib/rolePermissions";
import { PERMISSION_KEYS } from "@/lib/permissions";

export async function GET() {
  const staff = await requireStaff();
  if (!staff || !canEditPermissionMatrix(staff.role)) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const rows = await prisma.rolePermission.findMany();
  const matrix: Record<string, Record<string, boolean>> = {};
  for (const role of ALL_ROLES) matrix[role] = {};
  for (const row of rows) matrix[row.role][row.key] = row.allowed;

  return NextResponse.json({ matrix });
}

const schema = z.object({
  role: z.enum(["MASTER", "MANAGER", "SUPERVISOR", "HR", "OFFICER"]),
  key: z.string().refine((k) => PERMISSION_KEYS.includes(k), "permission key ไม่ถูกต้อง"),
  allowed: z.boolean(),
});

export async function PATCH(req: NextRequest) {
  const staff = await requireStaff();
  if (!staff || !canEditPermissionMatrix(staff.role)) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const row = await prisma.rolePermission.upsert({
    where: { role_key: { role: parsed.data.role, key: parsed.data.key } },
    create: { role: parsed.data.role, key: parsed.data.key, allowed: parsed.data.allowed },
    update: { allowed: parsed.data.allowed },
  });

  return NextResponse.json({ ok: true, row });
}
