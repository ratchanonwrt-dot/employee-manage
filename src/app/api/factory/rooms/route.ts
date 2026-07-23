import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";

const schema = z.object({
  roomNumber: z.string().min(1),
  location: z.enum(["INSIDE_FACTORY", "OUTSIDE_FACTORY"]),
  capacity: z.number().int().min(0).nullable().optional(),
  notes: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("factory.room.create");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  try {
    const room = await prisma.factoryRoom.create({ data: parsed.data });
    return NextResponse.json({ ok: true, room });
  } catch {
    return NextResponse.json({ error: "เลขห้องนี้มีอยู่แล้ว" }, { status: 409 });
  }
}
