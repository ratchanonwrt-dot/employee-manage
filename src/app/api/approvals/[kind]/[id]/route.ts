import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";

type Kind = "schedule" | "branch-adjustments" | "factory-adjustments";

function isKind(v: string): v is Kind {
  return v === "schedule" || v === "branch-adjustments" || v === "factory-adjustments";
}

const patchSchema = z.object({ approved: z.boolean() });

export async function PATCH(req: NextRequest, { params }: { params: { kind: string; id: string } }) {
  const staff = await requirePermission("payroll.entryApproval.approve");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });
  if (!isKind(params.kind)) return NextResponse.json({ error: "ไม่ถูกต้อง" }, { status: 400 });

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const data = parsed.data.approved ? { approvedByUserId: staff.accountId, approvedAt: new Date() } : { approvedByUserId: null, approvedAt: null };

  try {
    if (params.kind === "schedule") {
      await prisma.dailyShiftOverride.update({ where: { id: params.id }, data });
    } else if (params.kind === "branch-adjustments") {
      await prisma.branchPayrollAdjustment.update({ where: { id: params.id }, data });
    } else {
      await prisma.factoryPayrollAdjustment.update({ where: { id: params.id }, data });
    }
  } catch {
    return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}

// Reject = the entry is wrong and shouldn't count toward payroll at all, unlike
// "ยกเลิก Approve" (PATCH approved:false) which just sends it back to pending.
// There's no separate "rejected" status to preserve — rejecting removes the
// row outright, same as deleting it from its own entry page.
export async function DELETE(_req: NextRequest, { params }: { params: { kind: string; id: string } }) {
  const staff = await requirePermission("payroll.entryApproval.approve");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });
  if (!isKind(params.kind)) return NextResponse.json({ error: "ไม่ถูกต้อง" }, { status: 400 });

  try {
    if (params.kind === "schedule") {
      await prisma.dailyShiftOverride.delete({ where: { id: params.id } });
    } else if (params.kind === "branch-adjustments") {
      await prisma.branchPayrollAdjustment.delete({ where: { id: params.id } });
    } else {
      await prisma.factoryPayrollAdjustment.delete({ where: { id: params.id } });
    }
  } catch {
    return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
