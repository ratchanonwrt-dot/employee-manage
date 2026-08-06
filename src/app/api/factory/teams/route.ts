import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { requirePermission } from "@/lib/rolePermissions";

export async function GET() {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const teams = await prisma.factoryTeam.findMany({ orderBy: { name: "asc" } });
  return NextResponse.json({ teams });
}

const schema = z.object({ name: z.string().min(1) });

export async function POST(req: NextRequest) {
  const staff = await requirePermission("factory.team.create");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  try {
    const team = await prisma.factoryTeam.create({ data: { name: parsed.data.name } });
    return NextResponse.json({ ok: true, team });
  } catch {
    return NextResponse.json({ error: "ชื่อทีมนี้มีอยู่แล้ว" }, { status: 409 });
  }
}
