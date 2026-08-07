import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("factory.attendance.edit");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const entry = await prisma.factoryPayrollAdjustment.findUnique({ where: { id: params.id } });
  if (!entry) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });

  await prisma.factoryPayrollAdjustment.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
