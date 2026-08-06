import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { diffEmployeeFields } from "@/lib/employeeAudit";

export async function DELETE(_req: NextRequest, { params }: { params: { id: string; employeeId: string } }) {
  const staff = await requirePermission("factory.employee.edit.room");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const employee = await prisma.factoryEmployee.findUnique({ where: { id: params.employeeId } });
  if (!employee || employee.roomId !== params.id) {
    return NextResponse.json({ error: "ไม่พบพนักงานในห้องนี้" }, { status: 404 });
  }

  const changes = diffEmployeeFields({ roomId: employee.roomId }, { roomId: null });
  await prisma.$transaction(async (tx) => {
    await tx.factoryEmployee.update({ where: { id: employee.id }, data: { roomId: null } });
    await tx.factoryRoom.updateMany({ where: { id: params.id, headOccupantId: employee.id }, data: { headOccupantId: null } });
    if (Object.keys(changes).length) {
      await tx.factoryEmployeeChangeLog.create({
        data: { employeeId: employee.id, changedByUserId: staff.accountId, action: "UPDATE", changes: changes as Prisma.InputJsonValue },
      });
    }
  });
  return NextResponse.json({ ok: true });
}
