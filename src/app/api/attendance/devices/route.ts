import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { parseUserAgent } from "@/lib/deviceInfo";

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

  // What an already-trusted device at each branch looks like, so a pairing
  // request can be described as "same as the one you already approved" or
  // "something else" — the question HR is actually being asked.
  const approvedByBranch = new Map<string, { userAgents: Set<string>; ips: Set<string> }>();
  for (const d of devices) {
    if (!d.approvedAt || !d.isActive) continue;
    const entry = approvedByBranch.get(d.branchId) ?? { userAgents: new Set(), ips: new Set() };
    if (d.userAgent) entry.userAgents.add(d.userAgent);
    if (d.lastSeenIp) entry.ips.add(d.lastSeenIp);
    approvedByBranch.set(d.branchId, entry);
  }

  return NextResponse.json({
    devices: devices.map((d) => {
      const known = approvedByBranch.get(d.branchId);
      const isFirstForBranch = !known || known.userAgents.size === 0;
      return {
        id: d.id,
        branchCode: d.branch.code,
        branchName: d.branch.name,
        label: d.label,
        pairedPhone: d.pairedPhone,
        /** Readable handset, e.g. "iPhone · iOS 17 · Safari". */
        deviceLabel: parseUserAgent(d.userAgent).label,
        userAgent: d.userAgent,
        isActive: d.isActive,
        approvedAt: d.approvedAt,
        approvedByName: d.approvedByUser?.name ?? null,
        pairedAt: d.pairedAt,
        lastSeenAt: d.lastSeenAt,
        lastSeenIp: d.lastSeenIp,
        punchCount: d._count.checkIns,
        /** No approved device at this branch yet — nothing to compare against,
         * so "different handset" would be misleading rather than a warning. */
        isFirstForBranch,
        /** A handset this branch has never had approved before. */
        unfamiliarDevice:
          !d.approvedAt && !isFirstForBranch && Boolean(d.userAgent) && !known!.userAgents.has(d.userAgent!),
        /** Connecting from somewhere the branch's approved device doesn't. */
        unfamiliarNetwork:
          !d.approvedAt && !isFirstForBranch && Boolean(d.lastSeenIp) && !known!.ips.has(d.lastSeenIp!),
      };
    }),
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
