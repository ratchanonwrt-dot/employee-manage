import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { canManagePaymentAgents } from "@/lib/paymentAgents";

const schema = z.object({
  nickname: z.string().trim().min(1, "กรุณาใส่ชื่อเรียก").max(30),
  holderType: z.enum(["branch", "factory"]),
  holderId: z.string().min(1, "กรุณาเลือกเจ้าของบัญชี"),
});

/** เพิ่มตัวแทนรับเงินโอน — the holder must be a current employee with an
 * account number on file, since every member's pay will land in that account. */
export async function POST(req: NextRequest) {
  const staff = await requireStaff();
  if (!staff || !(await canManagePaymentAgents(staff.role))) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const { nickname, holderType, holderId } = parsed.data;

  const select = { id: true, isActive: true, bankAccountNumber: true } as const;
  const holder =
    holderType === "branch"
      ? await prisma.employee.findUnique({ where: { id: holderId }, select })
      : await prisma.factoryEmployee.findUnique({ where: { id: holderId }, select });
  if (!holder || !holder.isActive) return NextResponse.json({ error: "ไม่พบพนักงานคนนี้ (หรือลาออกแล้ว)" }, { status: 404 });
  if (!holder.bankAccountNumber?.trim()) {
    return NextResponse.json({ error: "พนักงานคนนี้ยังไม่มีเลขบัญชี — ใส่เลขบัญชีในข้อมูลพนักงานก่อน" }, { status: 400 });
  }

  const key = holderType === "branch" ? { holderEmployeeId: holderId } : { holderFactoryEmployeeId: holderId };
  const existing = await prisma.paymentAgent.findFirst({ where: key, select: { id: true, nickname: true } });
  if (existing) return NextResponse.json({ error: `คนนี้เป็นตัวแทนรับเงินโอนอยู่แล้ว (${existing.nickname})` }, { status: 409 });

  const agent = await prisma.paymentAgent.create({ data: { nickname, ...key } });
  return NextResponse.json({ ok: true, agent });
}
