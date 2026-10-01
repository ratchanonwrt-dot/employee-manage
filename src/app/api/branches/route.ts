import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { requireStaff } from "@/lib/requireStaff";

/** Every branch's check-in login ID in one place — a mismatch here (staff at
 * one shop typing the login ID that's actually recorded against a different
 * branch) silently pairs their tablet with the wrong branch's roster and
 * confused HR once already. Viewing is open to any signed-in staff, same as
 * the main branches page — only editing is permission-gated. */
export async function GET() {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const branches = await prisma.branch.findMany({
    where: { isActive: true },
    select: { id: true, code: true, name: true, checkInLoginId: true, phone: true },
    orderBy: { name: "asc" },
  });
  return NextResponse.json({ branches });
}

const requirement = z.number().int().min(0).max(99);

const schema = z.object({
  code: z.string().min(2).max(20),
  name: z.string().min(1),
  address: z.string().optional(),
  phone: z.string().optional(),
  notes: z.string().optional(),
  // Opening day for a shop added before it opens ("กำลังจะเปิด").
  opensFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  canRotate: z.boolean().optional(),
  transportPerTrip: z.number().min(0).nullable().optional(),
  monRequired: requirement.optional(),
  tueRequired: requirement.optional(),
  wedRequired: requirement.optional(),
  thuRequired: requirement.optional(),
  friRequired: requirement.optional(),
  satRequired: requirement.optional(),
  sunRequired: requirement.optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("branch.create");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  try {
    const branch = await prisma.branch.create({
      data: {
        ...parsed.data,
        code: parsed.data.code.toUpperCase(),
        transportPerTrip: parsed.data.transportPerTrip ?? undefined,
        opensFrom: parsed.data.opensFrom ? new Date(`${parsed.data.opensFrom}T00:00:00.000Z`) : undefined,
      },
    });
    return NextResponse.json({ ok: true, branch });
  } catch {
    return NextResponse.json({ error: "รหัสสาขานี้มีอยู่แล้ว" }, { status: 409 });
  }
}
