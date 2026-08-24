import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ingestFactoryPunches, parseInstant, type ParsedPunch } from "@/lib/factoryPunchIngest";

/** Ingest for a networked fingerprint terminal.
 *
 * The terminal itself never talks to this endpoint. A small bridge process on
 * the factory network reads the device (see scripts/fingerprint-bridge) and
 * POSTs batches here — which is what makes this work with essentially any
 * terminal, keeps the device off the public internet, and means a machine
 * that's been offline for a day can catch up by re-sending.
 *
 * Re-sending is the normal case, not an error: the bridge asks GET below what
 * we already have and sends everything newer, and the unique index on
 * (scannerUserId, at) collapses any overlap.
 *
 * A terminal with no network at all exports the same punches to a USB stick
 * instead — see /api/factory/punch/import. */

const punchSchema = z.object({
  /** The "User ID" enrolled on the device keypad — a number, sent as a string
   * because devices pad these differently (1 vs 0001) and we compare exactly. */
  scannerUserId: z.string().min(1).max(40),
  /** ISO 8601. Without an offset it is read as Bangkok local time, which is
   * what every terminal of this kind reports. */
  at: z.string().min(10),
  direction: z.enum(["IN", "OUT"]).optional(),
  raw: z.record(z.unknown()).optional(),
});

const bodySchema = z.object({
  deviceSerial: z.string().max(60).optional(),
  punches: z.array(punchSchema).min(1).max(500),
});

function authorized(req: NextRequest): boolean {
  const expected = process.env.FACTORY_SCANNER_API_KEY;
  if (!expected) return false;
  const provided = req.headers.get("x-api-key") ?? "";
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** How far back the bridge should re-send, expressed as "what do you already
 * have?". The bridge starts from this and sends everything newer, so a bridge
 * that was switched off for a month catches up completely on its next run —
 * the terminal holds tens of thousands of punches, and the only thing that used
 * to lose them was this side asking for a fixed number of days back. */
export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const deviceSerial = req.nextUrl.searchParams.get("deviceSerial");
  const latest = await prisma.factoryPunch.findFirst({
    where: deviceSerial ? { deviceSerial } : {},
    orderBy: { at: "desc" },
    select: { at: true },
  });

  return NextResponse.json({
    latestAt: latest?.at.toISOString() ?? null,
    total: await prisma.factoryPunch.count(deviceSerial ? { where: { deviceSerial } } : undefined),
  });
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid body" }, { status: 400 });
  }

  const punches: ParsedPunch[] = [];
  const invalid: string[] = [];
  for (const p of parsed.data.punches) {
    const at = parseInstant(p.at);
    if (!at) {
      invalid.push(p.at);
      continue;
    }
    punches.push({ scannerUserId: p.scannerUserId, at, direction: p.direction ?? null, raw: p.raw });
  }

  const result = await ingestFactoryPunches(punches, { deviceSerial: parsed.data.deviceSerial ?? null });

  return NextResponse.json({
    ok: true,
    received: parsed.data.punches.length,
    inserted: result.inserted,
    skipped: result.skipped,
    invalid,
    /** Enrollment numbers with nobody attached yet. They ARE stored; HR maps
     * them on the factory attendance page and the rows attach retroactively. */
    unmapped: result.unmapped,
  });
}
