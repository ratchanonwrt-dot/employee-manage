import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { requirePermission } from "@/lib/rolePermissions";
import { dateKey } from "@/lib/shiftCoverage";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const entries = await prisma.transportAdvancePayment.findMany({
    where: { employeeId: params.id },
    include: { recordedByUser: { select: { name: true } } },
    orderBy: { coverStart: "desc" },
  });

  return NextResponse.json({
    entries: entries.map((e) => ({
      id: e.id,
      amount: Number(e.amount),
      coverStart: dateKey(e.coverStart),
      coverEnd: dateKey(e.coverEnd),
      note: e.note,
      recordedByName: e.recordedByUser.name,
      createdAt: e.createdAt,
    })),
  });
}

const postSchema = z.object({
  amount: z.number().positive(),
  coverStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  coverEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().optional(),
});

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("payroll.transportAdvance.edit");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const employee = await prisma.employee.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!employee) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const coverStart = new Date(`${parsed.data.coverStart}T00:00:00.000Z`);
  const coverEnd = new Date(`${parsed.data.coverEnd}T00:00:00.000Z`);
  if (coverStart > coverEnd) {
    return NextResponse.json({ error: "วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด" }, { status: 400 });
  }

  const created = await prisma.transportAdvancePayment.create({
    data: {
      employeeId: params.id,
      amount: parsed.data.amount,
      coverStart,
      coverEnd,
      note: parsed.data.note,
      recordedByUserId: staff.accountId,
    },
  });

  return NextResponse.json({ ok: true, id: created.id });
}
