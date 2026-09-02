import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { requirePermission } from "@/lib/rolePermissions";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const bills = await prisma.staffRoomUtilityBill.findMany({
    where: { roomId: params.id },
    orderBy: { month: "desc" },
  });
  return NextResponse.json({ bills });
}

const schema = z.object({
  month: z.string().regex(MONTH_RE),
  totalBill: z.number().min(0),
});

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("housing.room.utilityBill.edit");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const room = await prisma.staffRoom.findUnique({
    where: { id: params.id },
    include: { occupants: { where: { isActive: true }, select: { id: true } } },
  });
  if (!room) return NextResponse.json({ error: "ไม่พบห้อง" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  // Snapshot who lives here right now — this bill is split among exactly these
  // people forever, so moving someone in or out next month can never re-price
  // a month that's already been paid. Re-typing the same month's bill re-snaps
  // it (the amount was wrong, so who owes what is being restated too).
  const occupantIds = room.occupants.map((o) => o.id);

  const bill = await prisma.staffRoomUtilityBill.upsert({
    where: { roomId_month: { roomId: params.id, month: parsed.data.month } },
    create: { roomId: params.id, month: parsed.data.month, totalBill: parsed.data.totalBill, occupantIds },
    update: { totalBill: parsed.data.totalBill, occupantIds },
  });

  return NextResponse.json({ ok: true, bill });
}
