import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { diffEmployeeFields } from "@/lib/employeeAudit";

const schema = z.object({ employeeId: z.string().min(1) });

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("factory.employee.edit.room");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const room = await prisma.factoryRoom.findUnique({
    where: { id: params.id },
    include: { occupants: { where: { isActive: true }, select: { id: true } } },
  });
  if (!room) return NextResponse.json({ error: "ไม่พบห้อง" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const employee = await prisma.factoryEmployee.findUnique({ where: { id: parsed.data.employeeId } });
  if (!employee) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });
  const alreadyInThisRoom = employee.roomId === room.id;
  if (!alreadyInThisRoom && room.capacity != null && room.occupants.length >= room.capacity) {
    return NextResponse.json({ error: "ห้องนี้เต็มแล้ว" }, { status: 409 });
  }

  const changes = diffEmployeeFields({ roomId: employee.roomId }, { roomId: room.id });
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.factoryEmployee.update({ where: { id: employee.id }, data: { roomId: room.id } });
    if (Object.keys(changes).length) {
      await tx.factoryEmployeeChangeLog.create({
        data: { employeeId: employee.id, changedByUserId: staff.accountId, action: "UPDATE", changes: changes as Prisma.InputJsonValue },
      });
    }
    return result;
  });
  return NextResponse.json({ ok: true, employee: updated });
}
