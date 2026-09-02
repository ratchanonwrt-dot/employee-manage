import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";

const patchSchema = z.object({ approved: z.boolean() });

/** Approve (or un-approve) a TikTok commission entry — a single sign-off by
 * anyone holding office.tiktok.approve, vouching the live really happened and
 * the sales amount matches. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("office.tiktok.approve");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const target = await prisma.tiktokCommission.findUnique({ where: { id: params.id } });
  if (!target) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });

  const entry = await prisma.tiktokCommission.update({
    where: { id: params.id },
    data: parsed.data.approved
      ? { approvedByUserId: staff.accountId, approvedAt: new Date() }
      : { approvedByUserId: null, approvedAt: null },
  });
  return NextResponse.json({ ok: true, approved: !!entry.approvedAt });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("office.tiktok.record");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const target = await prisma.tiktokCommission.findUnique({ where: { id: params.id } });
  if (!target) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });
  // Once approved, the row is a vouched-for record — un-approve first
  // (office.tiktok.approve) before it can be deleted.
  if (target.approvedAt) return NextResponse.json({ error: "รายการนี้ approve แล้ว ต้องยกเลิก approve ก่อนถึงจะลบได้" }, { status: 409 });

  await prisma.tiktokCommission.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
