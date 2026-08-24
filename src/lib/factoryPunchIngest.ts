import { prisma } from "@/lib/prisma";
import { resolveFactoryShift, shiftWorkDate } from "@/lib/attendance";

/** Turning raw scanner punches into rows, shared by the two ways they arrive:
 * pushed in by the network bridge, and read off a USB stick exported from a
 * terminal that has no network at all (the LX50). Both paths must agree on how
 * a punch is dated and de-duplicated, so both go through here. */

export interface ParsedPunch {
  scannerUserId: string;
  /** Bangkok wall-clock, no zone — what every one of these terminals reports. */
  at: Date;
  direction?: "IN" | "OUT" | null;
  raw?: Record<string, unknown>;
}

/** "2026-08-21T08:03:11" (no offset) is Bangkok local; anything carrying an
 * explicit offset or Z is taken at face value. */
export function parseInstant(value: string): Date | null {
  const trimmed = value.trim();
  const hasZone = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(trimmed);
  const parsed = new Date(hasZone ? trimmed : `${trimmed.replace(" ", "T")}+07:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const TIMESTAMP_RE = /\d{4}[-/]\d{1,2}[-/]\d{1,2}[ T]\d{1,2}:\d{2}(?::\d{2})?/;

/** Parse a ZKTeco attendance export ("attlog.dat", or "1_attlog.dat" — the
 * prefix is just the device number).
 *
 * The layout is tab-separated user id, timestamp, then status columns that
 * differ between firmwares. Rather than trusting column positions, this finds
 * the timestamp by shape and takes the first token as the user id, so a file
 * with an extra or missing trailing column still reads correctly. */
export function parseAttlog(text: string): { punches: ParsedPunch[]; invalidLines: string[] } {
  const punches: ParsedPunch[] = [];
  const invalidLines: string[] = [];

  // Strip a UTF-8 BOM; these files come off a Windows-formatted USB stick.
  for (const rawLine of text.replace(/^﻿/, "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const stamp = TIMESTAMP_RE.exec(line);
    const scannerUserId = line.split(/\s+/)[0]?.trim();
    if (!stamp || !scannerUserId || !/^\d+$/.test(scannerUserId)) {
      invalidLines.push(line.slice(0, 120));
      continue;
    }

    const at = parseInstant(stamp[0]);
    if (!at) {
      invalidLines.push(line.slice(0, 120));
      continue;
    }

    punches.push({ scannerUserId, at });
  }

  return { punches, invalidLines };
}

export interface IngestResult {
  /** Rows left after identical duplicates within the batch were collapsed. */
  received: number;
  inserted: number;
  /** Already had them — re-sending is normal, not an error. */
  skipped: number;
  /** Enrollment numbers nobody has mapped to a person yet. */
  unmapped: string[];
  /** Per enrollment number, enough for a human to work out who it is. */
  perScannerId: {
    scannerUserId: string;
    count: number;
    firstAt: Date;
    lastAt: Date;
    employeeName: string | null;
  }[];
}

/** Insert punches, dating each by the shift its owner actually works.
 *
 * `dryRun` returns exactly what would happen without writing, which is what the
 * file-import screen shows before anyone commits a stack of rows read off a USB
 * stick. */
export async function ingestFactoryPunches(
  input: ParsedPunch[],
  options: { deviceSerial?: string | null; dryRun?: boolean } = {}
): Promise<IngestResult> {
  // Exports repeat lines and the bridge re-sends overlapping windows, so the
  // same (person, instant) can appear several times in one batch. The database
  // would collapse them anyway; doing it here first is what makes the preview's
  // "X new rows" match what actually lands.
  const seen = new Set<string>();
  const punches = input.filter((p) => {
    const key = `${p.scannerUserId}|${p.at.getTime()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const scannerIds = [...new Set(punches.map((p) => p.scannerUserId))];

  const employees = await prisma.factoryEmployee.findMany({
    where: { scannerUserId: { in: scannerIds } },
    select: {
      id: true,
      name: true,
      scannerUserId: true,
      shiftStartTime: true,
      shiftEndTime: true,
      team: { select: { startTime: true, endTime: true } },
    },
  });
  const ownerByScannerId = new Map(
    employees.map((e) => [
      e.scannerUserId!,
      { id: e.id, name: e.name, startMinutes: resolveFactoryShift(e).startMinutes },
    ])
  );

  const rows = punches.map((p) => {
    const owner = ownerByScannerId.get(p.scannerUserId);
    return {
      scannerUserId: p.scannerUserId,
      employeeId: owner?.id ?? null,
      // An unmapped number has no shift to consult, so it falls back to the
      // day-shift rule and is corrected when HR maps it — see the factory
      // employee PATCH route, which re-dates the punches it claims.
      workDate: shiftWorkDate(p.at, owner?.startMinutes ?? null),
      direction: p.direction ?? null,
      at: p.at,
      deviceSerial: options.deviceSerial ?? null,
      raw: p.raw as object | undefined,
    };
  });

  const perScannerId = scannerIds.map((scannerUserId) => {
    const own = punches.filter((p) => p.scannerUserId === scannerUserId);
    const times = own.map((p) => p.at.getTime());
    return {
      scannerUserId,
      count: own.length,
      firstAt: new Date(Math.min(...times)),
      lastAt: new Date(Math.max(...times)),
      employeeName: ownerByScannerId.get(scannerUserId)?.name ?? null,
    };
  });

  const unmapped = scannerIds.filter((id) => !ownerByScannerId.has(id));

  if (options.dryRun) {
    // Count how many of these we already hold, so the preview says "300 new,
    // 900 you already have" instead of implying every row is about to land.
    const existing = rows.length
      ? await prisma.factoryPunch.count({
          where: { OR: rows.map((r) => ({ scannerUserId: r.scannerUserId, at: r.at })) },
        })
      : 0;
    return {
      received: punches.length,
      inserted: rows.length - existing,
      skipped: existing,
      unmapped,
      perScannerId,
    };
  }

  const result = rows.length ? await prisma.factoryPunch.createMany({ data: rows, skipDuplicates: true }) : { count: 0 };

  return {
    received: punches.length,
    inserted: result.count,
    skipped: rows.length - result.count,
    unmapped,
    perScannerId,
  };
}
