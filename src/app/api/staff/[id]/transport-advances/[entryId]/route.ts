import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";

export async function DELETE(_req: NextRequest, { params }: { params: { id: string; entryId: string } }) {
  const staff = await requirePermission("payroll.transportAdvance.edit");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const entry = await prisma.transportAdvancePayment.findUnique({ where: { id: params.entryId } });
  if (!entry || entry.employeeId !== params.id) {
    return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });
  }

  await prisma.transportAdvancePayment.delete({ where: { id: params.entryId } });
  return NextResponse.json({ ok: true });
}
