import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";

/** The paired tablets, and the gate in front of them.
 *
 * Anyone who knows a branch code can pair a device to a phone they control, so
 * pairing on its own grants nothing: a device records attendance only after
 * someone here approves it. Revoking is the answer to "เครื่องหาย" — the cookie
 * stops working on its very next request, without touching any punch it already
 * recorded. */

export async function GET() {
  const staff = await requirePermission("attendance.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const devices = await prisma.branchCheckInDevice.findMany({
    include: {
      branch: { select: { code: true, name: true } },
      approvedByUser: { select: { name: true } },
      _count: { select: { checkIns: true } },
    },
    // Devices waiting for a decision come first — that is the one row on this
    // page that needs someone to do something.
    orderBy: [{ approvedAt: "asc" }, { isActive: "desc" }, { pairedAt: "desc" }],
  });

  return NextResponse.json({
    devices: devices.map((d) => ({
      id: d.id,
      branchCode: d.branch.code,
      branchName: d.branch.name,
      label: d.label,
      pairedPhone: d.pairedPhone,
      userAgent: d.userAgent,
      isActive: d.isActive,
      approvedAt: d.approvedAt,
      approvedByName: d.approvedByUser?.name ?? null,
      pairedAt: d.pairedAt,
      lastSeenAt: d.lastSeenAt,
      lastSeenIp: d.lastSeenIp,
      punchCount: d._count.checkIns,
    })),
  });
}

const patchSchema = z.object({
  deviceId: z.string(),
  action: z.enum(["approve", "revoke"]),
});

export async function PATCH(req: NextRequest) {
  const staff = await requirePermission("attendance.device.manage");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  // Revoking clears the approval too, so a device that comes back has to be
  // judged again rather than silently resuming its old rights.
  const data =
    parsed.data.action === "approve"
      ? { approvedAt: new Date(), approvedByUserId: staff.accountId, isActive: true, revokedAt: null }
      : { isActive: false, revokedAt: new Date(), approvedAt: null, approvedByUserId: null };

  const device = await prisma.branchCheckInDevice.update({
    where: { id: parsed.data.deviceId },
    data,
  });

  return NextResponse.json({ ok: true, device });
}
