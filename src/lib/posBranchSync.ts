import { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** Mirrors branch existence from the POS/IMS into this app.
 *
 * The POS's own branch table (public.branches in the IMS Supabase project) is
 * where a new shop first exists — the moment it has a code and sales start
 * flowing, HR needs it here too for scheduling, check-in and payroll. Until
 * now someone had to notice and type it in by hand, and Nirvana Porch sat
 * missing for days. So: any active POS branch we don't have yet is created
 * automatically (with default shift/headcount settings for HR to tune), and a
 * POS branch we already have but had switched off is switched back on.
 *
 * Deliberately one-directional and never destructive: names HR has localised
 * ("อโศก (Asoke)") are kept, and a branch the POS has closed is only REPORTED,
 * never deactivated here — employees, schedules and payroll history still hang
 * off it and HR decides when it's really done. Reads the POS through the same
 * read-only database role Finance already uses (POS_DATABASE_URL). */

// POS pseudo-branches (special-order buckets) — real sales, but nobody is
// scheduled or checks in there, so they never become HR branches.
const IGNORED_POS_CODES = new Set(["SPECIAL1", "SPECIAL2"]);

// Branches typed in by hand before posCode existed, under a code that differs
// from the POS's own. Bridged once on first sync (posCode gets stored), after
// which this table is no longer consulted for them.
const LEGACY_CODE_TO_POS: Record<string, string> = { SILOM: "PARK SILOM 2" };

export interface PosBranchSyncResult {
  ok: boolean;
  error?: string;
  created: { code: string; name: string }[];
  activated: string[];
  linked: string[]; // existing branches that just got their posCode recorded
  posInactive: string[]; // active here, but the POS has closed them — for HR to review
  at: string;
}

let posClient: PrismaClient | null = null;
function getPosClient(): PrismaClient | null {
  const url = process.env.POS_DATABASE_URL;
  if (!url) return null;
  // A second client of the same generated schema is fine here: it is only ever
  // used for raw SQL against the POS's public schema, never Prisma models.
  posClient ??= new PrismaClient({ datasources: { db: { url } } });
  return posClient;
}

export async function syncBranchesFromPos(): Promise<PosBranchSyncResult> {
  const now = new Date();
  const result: PosBranchSyncResult = { ok: true, created: [], activated: [], linked: [], posInactive: [], at: now.toISOString() };
  const pos = getPosClient();
  if (!pos) return { ...result, ok: false, error: "POS_DATABASE_URL ยังไม่ได้ตั้งค่า" };

  try {
    const posBranches = await pos.$queryRaw<{ code: string; name: string; is_active: boolean }[]>`
      SELECT code, name, is_active FROM public.branches
    `;
    const ours = await prisma.branch.findMany({ select: { id: true, code: true, posCode: true, isActive: true, closedFrom: true } });
    const byPosCode = new Map(ours.filter((b) => b.posCode).map((b) => [b.posCode as string, b]));
    const byCode = new Map(ours.map((b) => [b.code, b]));
    const byLegacy = new Map(ours.filter((b) => LEGACY_CODE_TO_POS[b.code]).map((b) => [LEGACY_CODE_TO_POS[b.code], b]));

    for (const p of posBranches) {
      if (IGNORED_POS_CODES.has(p.code)) continue;
      const match = byPosCode.get(p.code) ?? byCode.get(p.code) ?? byLegacy.get(p.code);

      if (!match) {
        if (!p.is_active) continue;
        await prisma.branch.create({ data: { code: p.code, name: p.name, posCode: p.code, posSyncedAt: now } });
        result.created.push({ code: p.code, name: p.name });
        continue;
      }

      const data: { posCode?: string; posSyncedAt?: Date; isActive?: boolean } = {};
      if (!match.posCode) {
        data.posCode = p.code;
        data.posSyncedAt = now;
        result.linked.push(match.code);
      }
      // closedFrom set = HR closed this shop on purpose in this app; POS often
      // lags behind (or never marks it), so it must not reopen it.
      if (p.is_active && !match.isActive && !match.closedFrom) {
        data.isActive = true;
        result.activated.push(match.code);
      }
      if (!p.is_active && match.isActive) result.posInactive.push(match.code);
      if (Object.keys(data).length > 0) await prisma.branch.update({ where: { id: match.id }, data });
    }
  } catch (e) {
    return { ...result, ok: false, error: e instanceof Error ? e.message.split("\n")[0] : String(e) };
  }
  return result;
}

// Pages call this on load so a new POS branch shows up the first time anyone
// opens the app that day, without every page paying for a cross-database
// query — one run per instance per 10 minutes, and a failure never blocks
// the page (the daily cron is the guaranteed pass).
let lastRun = 0;
let lastResult: PosBranchSyncResult | null = null;
const THROTTLE_MS = 10 * 60 * 1000;

export async function syncBranchesFromPosThrottled(): Promise<PosBranchSyncResult | null> {
  if (lastResult && Date.now() - lastRun < THROTTLE_MS) return lastResult;
  lastRun = Date.now();
  lastResult = await syncBranchesFromPos();
  return lastResult;
}
