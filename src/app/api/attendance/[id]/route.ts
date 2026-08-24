import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";

/** Remove one punch — for the everyday mistake this system will actually
 * produce: two people at one tablet and somebody taps the wrong name.
 *
 * Deleting attendance evidence is exactly the thing that shouldn't happen
 * quietly, so the removed row is written to EmployeeChangeLog first (the same
 * "who touched this record" trail used for employee edits). The punch row goes
 * away; the fact that someone removed it, and what it said, does not. */

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("attendance.edit");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const punch = await prisma.branchCheckIn.findUnique({ where: { id: params.id } });
  if (!punch) return NextResponse.json({ error: "ไม่พบรายการนี้" }, { status: 404 });

  await prisma.$transaction([
    prisma.employeeChangeLog.create({
      data: {
        employeeId: punch.employeeId,
        changedByUserId: staff.accountId,
        action: "CHECKIN_DELETE",
        changes: {
          workDate: punch.workDate.toISOString().slice(0, 10),
          direction: punch.direction,
          at: punch.at.toISOString(),
          branchId: punch.branchId,
          source: punch.source,
          selfieUrl: punch.selfieUrl,
          lateMinutes: punch.lateMinutes,
          note: punch.note,
        },
      },
    }),
    prisma.branchCheckIn.delete({ where: { id: punch.id } }),
  ]);

  return NextResponse.json({ ok: true });
}
