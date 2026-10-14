import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { canManagePaymentAgents, loadPaymentAgents } from "@/lib/paymentAgents";

const schema = z.object({
  nickname: z.string().trim().min(1, "กรุณาใส่ชื่อเรียก").max(30).optional(),
  isActive: z.boolean().optional(),
});

/** Rename, or turn an agent off/on. Turning one off while people are still paid
 * through it is refused — their pay would have nowhere to go. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaff();
  if (!staff || !(await canManagePaymentAgents(staff.role))) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const agent = (await loadPaymentAgents()).find((a) => a.id === params.id);
  if (!agent) return NextResponse.json({ error: "ไม่พบตัวแทนรับเงินโอน" }, { status: 404 });
  if (parsed.data.isActive === false && agent.memberCount > 0) {
    return NextResponse.json(
      { error: `ยังมีพนักงาน ${agent.memberCount} คนรับเงินผ่านบัญชีนี้ — เปลี่ยนช่องทางรับเงินของพวกเขาก่อน` },
      { status: 409 }
    );
  }

  const updated = await prisma.paymentAgent.update({ where: { id: params.id }, data: parsed.data });
  return NextResponse.json({ ok: true, agent: updated });
}
