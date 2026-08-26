import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import { BRANCH_FIELD_PERMISSION } from "@/lib/permissions";

const requirement = z.number().int().min(0).max(99);
/** "HH:MM", 24-hour — the shift window that decides "สาย" for this branch. */
const clockTime = z.string().regex(/^\d{1,2}:\d{2}$/, "เวลาต้องอยู่ในรูปแบบ HH:MM");

const schema = z.object({
  name: z.string().min(1).optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  notes: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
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

  const branch = await prisma.branch.update({ where: { id: params.id }, data });
  return NextResponse.json({ ok: true, branch });
}
