import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import { BRANCH_FIELD_PERMISSION } from "@/lib/permissions";
import { currentWorkDate } from "@/lib/attendance";
import { isActiveForClosedFrom, parseDateKey } from "@/lib/branchClosure";

const requirement = z.number().int().min(0).max(99);
/** "HH:MM", 24-hour — the shift window that decides "สาย" for this branch. */
const clockTime = z.string().regex(/^\d{1,2}:\d{2}$/, "เวลาต้องอยู่ในรูปแบบ HH:MM");

const schema = z.object({
  name: z.string().min(1).optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  notes: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
  // "ปิดตั้งแต่วันไหน" — null reopens (or cancels a scheduled close).
  closedFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  // "กำลังจะเปิด" — opening day of a branch set up ahead of time; null = already open.
  opensFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  canRotate: z.boolean().optional(),
  transportPerTrip: z.number().min(0).nullable().optional(),
  monRequired: requirement.optional(),
  tueRequired: requirement.optional(),
  wedRequired: requirement.optional(),
  thuRequired: requirement.optional(),
  friRequired: requirement.optional(),
  satRequired: requirement.optional(),
  sunRequired: requirement.optional(),
  openTime: clockTime.optional(),
  closeTime: clockTime.optional(),
  halfDayStartTime: clockTime.optional(),
  ptOpenTime: clockTime.nullable().optional(),
  checkInEnabled: z.boolean().optional(),
  checkInLoginId: z.string().max(120).nullable().optional(),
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
      const permKey = BRANCH_FIELD_PERMISSION[key];
      return permKey && hasPermission(permissionMap, permKey);
    })
  );

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "ไม่มีสิทธิ์แก้ไขข้อมูลที่ส่งมา" }, { status: 403 });
  }

  // isActive and closedFrom always move together, so the two can never
  // disagree: closedFrom decides isActive (a future date stays open until that
  // day), and a bare isActive toggle stamps/clears today as the closing date.
  if ("closedFrom" in data) {
    const closedFrom = data.closedFrom ? parseDateKey(data.closedFrom as string) : null;
    data.closedFrom = closedFrom;
    data.isActive = isActiveForClosedFrom(closedFrom);
  } else if ("isActive" in data) {
    data.closedFrom = data.isActive ? null : currentWorkDate();
  }
  if ("opensFrom" in data) data.opensFrom = data.opensFrom ? parseDateKey(data.opensFrom as string) : null;

  const current = await prisma.branch.findUnique({ where: { id: params.id }, select: { opensFrom: true, closedFrom: true } });
  if (!current) return NextResponse.json({ error: "ไม่พบสาขา" }, { status: 404 });
  const finalOpens = ("opensFrom" in data ? data.opensFrom : current.opensFrom) as Date | null;
  const finalCloses = ("closedFrom" in data ? data.closedFrom : current.closedFrom) as Date | null;
  if (finalOpens && finalCloses && finalCloses.getTime() <= finalOpens.getTime()) {
    return NextResponse.json({ error: "วันปิดสาขาต้องอยู่หลังวันเปิดสาขา" }, { status: 400 });
  }

  const branch = await prisma.branch.update({ where: { id: params.id }, data });
  return NextResponse.json({ ok: true, branch });
}
