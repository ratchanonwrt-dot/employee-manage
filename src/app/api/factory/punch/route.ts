import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { resolveFactoryShift, shiftWorkDate } from "@/lib/attendance";

/** Ingest for the factory's fingerprint terminal.
 *
 * The terminal itself never talks to this endpoint. A small bridge process on
 * the factory network reads the device (see scripts/fingerprint-bridge) and
 * POSTs batches here — which is what makes this work with essentially any
 * terminal, keeps the device off the public internet, and means a machine
 * that's been offline for a day can catch up by re-sending.
 *
 * Re-sending is the normal case, not an error: the bridge can't reliably know
 * what we already have, so it re-sends a rolling window and the unique index on
 * (scannerUserId, at) collapses the overlap. */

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

/** "2026-08-21T08:03:11" (no offset) is Bangkok local; anything with an explicit
 * offset or Z is taken at face value. */
function parseInstant(value: string): Date | null {
  const hasZone = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(value.trim());
  const parsed = new Date(hasZone ? value : `${value.trim().replace(" ", "T")}+07:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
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

  const scannerIds = [...new Set(parsed.data.punches.map((p) => p.scannerUserId))];
  const employees = await prisma.factoryEmployee.findMany({
    where: { scannerUserId: { in: scannerIds } },
    select: {
      id: true,
      scannerUserId: true,
      shiftStartTime: true,
      shiftEndTime: true,
      team: { select: { startTime: true, endTime: true } },
    },
  });
  // The shift start decides which DAY each punch belongs to — a night worker's
  // 05:00 punch ends the previous evening's shift, it doesn't start a new day.
  // An unmapped number has no shift to consult yet, so it falls back to the
  // day-shift rule and is corrected when HR maps it (see the factory employee
  // PATCH route, which re-dates the punches it claims).
  const employeeByScannerId = new Map(
    employees.map((e) => [e.scannerUserId!, { id: e.id, startMinutes: resolveFactoryShift(e).startMinutes }])
  );

  const rows = [];
  const invalid: string[] = [];
  for (const p of parsed.data.punches) {
    const at = parseInstant(p.at);
    if (!at) {
      invalid.push(p.at);
      continue;
    }
    const owner = employeeByScannerId.get(p.scannerUserId);
    rows.push({
      scannerUserId: p.scannerUserId,
      employeeId: owner?.id ?? null,
      workDate: shiftWorkDate(at, owner?.startMinutes ?? null),
      direction: p.direction ?? null,
      at,
      deviceSerial: parsed.data.deviceSerial ?? null,
      raw: p.raw ? (p.raw as object) : undefined,
    });
  }

  const result = rows.length ? await prisma.factoryPunch.createMany({ data: rows, skipDuplicates: true }) : { count: 0 };

  const unmapped = scannerIds.filter((id) => !employeeByScannerId.has(id));

  return NextResponse.json({
    ok: true,
    received: parsed.data.punches.length,
    inserted: result.count,
    /** Already had them — the bridge's overlap window doing its job. */
    skipped: rows.length - result.count,
    invalid,
    /** Enrollment numbers with nobody attached yet. They ARE stored; HR maps
     * them on the factory attendance page and the rows attach retroactively. */
    unmapped,
  });
}
