import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";

/** The paired tablets. Revoking one is the answer to "เครื่องหาย" — the cookie
 * on that device stops working on its very next request, without touching any
 * punch it already recorded. */

export async function GET() {
  const staff = await requirePermission("attendance.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const devices = await prisma.branchCheckInDevice.findMany({
    include: { branch: { select: { code: true, name: true } }, _count: { select: { checkIns: true } } },
    orderBy: [{ isActive: "desc" }, { pairedAt: "desc" }],
  });

  return NextResponse.json({
    devices: devices.map((d) => ({
      id: d.id,
      branchCode: d.branch.code,
      branchName: d.branch.name,
      label: d.label,
      userAgent: d.userAgent,
      isActive: d.isActive,
      pairedAt: d.pairedAt,
      lastSeenAt: d.lastSeenAt,
      lastSeenIp: d.lastSeenIp,
      punchCount: d._count.checkIns,
    })),
  });
}

const patchSchema = z.object({
  deviceId: z.string(),
  isActive: z.boolean(),
});

export async function PATCH(req: NextRequest) {
  const staff = await requirePermission("attendance.device.manage");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const device = await prisma.branchCheckInDevice.update({
    where: { id: parsed.data.deviceId },
    data: {
      isActive: parsed.data.isActive,
      revokedAt: parsed.data.isActive ? null : new Date(),
    },
  });

  return NextResponse.json({ ok: true, device });
}
