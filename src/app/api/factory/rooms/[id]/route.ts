import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import { FACTORY_ROOM_FIELD_PERMISSION } from "@/lib/permissions";

const schema = z.object({
  roomNumber: z.string().min(1).optional(),
  location: z.enum(["INSIDE_FACTORY", "OUTSIDE_FACTORY"]).optional(),
  capacity: z.number().int().min(0).nullable().optional(),
  notes: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
  headOccupantId: z.string().nullable().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  const permissionMap = await getPermissionMap(staff.role);
  const data: Record<string, unknown> = Object.fromEntries(
    Object.entries(parsed.data).filter(([key]) => {
      const permKey = FACTORY_ROOM_FIELD_PERMISSION[key];
      return permKey && hasPermission(permissionMap, permKey);
    })
  );

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "ไม่มีสิทธิ์แก้ไขข้อมูลที่ส่งมา" }, { status: 403 });
  }

  if ("headOccupantId" in data && data.headOccupantId) {
    const candidate = await prisma.factoryEmployee.findUnique({ where: { id: data.headOccupantId as string }, select: { roomId: true } });
    if (!candidate || candidate.roomId !== params.id) {
      return NextResponse.json({ error: "หัวหน้าห้องต้องเป็นคนที่พักอยู่ในห้องนี้" }, { status: 400 });
    }
  }

  try {
    const room = await prisma.factoryRoom.update({ where: { id: params.id }, data });
    return NextResponse.json({ ok: true, room });
  } catch {
    return NextResponse.json({ error: "เลขห้องนี้มีอยู่แล้ว" }, { status: 409 });
  }
}
