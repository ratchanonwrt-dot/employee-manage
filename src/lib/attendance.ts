import type { ShiftLength } from "@prisma/client";

/** Grace period before an IN punch counts as "สาย". Company-wide, not
 * per-branch — the shift window itself is what differs between branches
 * (Branch.openTime / halfDayStartTime), not how forgiving we are. */
export const LATE_GRACE_MINUTES = 10;

/** Leaving more than this many minutes before closing counts as "ออกก่อน".
 * Same reasoning as the grace period above — one company-wide number. */
export const EARLY_OUT_GRACE_MINUTES = 15;

/** Factory shift window, "HH:MM" Bangkok. One factory, one shift, so unlike the
 * branches (whose hours follow each mall) these are company-wide constants —
 * same treatment as OT_RATE_PER_DAY in shiftCoverage.ts. */
export const FACTORY_START_TIME = "08:00";
export const FACTORY_END_TIME = "17:00";

/** Bangkok is a fixed +07:00 with no DST, so a constant offset is exact — no
 * timezone library needed, and it matches how the rest of this app treats
 * dates (UTC-midnight values standing for Thai calendar days). */
const BANGKOK_OFFSET_MINUTES = 7 * 60;

/** Punches before this Bangkok hour belong to the PREVIOUS work date. A branch
 * closing at 22:00 has staff punching out at 22:30, but a late close or a
 * clean-up shift can slip past midnight — without this, that OUT punch would
 * land on the next day and read as "came to work but never left" on both days. */
const DAY_ROLLOVER_HOUR = 4;

/** "HH:MM" -> minutes since midnight. Returns null on anything malformed, so a
 * bad Branch.openTime degrades to "can't judge lateness" instead of throwing
 * in the middle of someone's check-in. */
export function parseHhMm(value: string | null | undefined): number | null {
  if (!value) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** Minutes since midnight, Bangkok local, of a real instant. */
export function bangkokMinutesOfDay(at: Date): number {
  const shifted = at.getTime() + BANGKOK_OFFSET_MINUTES * 60_000;
  const msIntoDay = ((shifted % 86_400_000) + 86_400_000) % 86_400_000;
  return Math.floor(msIntoDay / 60_000);
}

/** The work date a punch belongs to, as a UTC-midnight Date — the same shape as
 * every other @db.Date value in this app. Anything before DAY_ROLLOVER_HOUR
 * Bangkok time is credited to the previous day (see the constant above). */
export function workDateFor(at: Date): Date {
  const shifted = new Date(at.getTime() + BANGKOK_OFFSET_MINUTES * 60_000);
  if (shifted.getUTCHours() < DAY_ROLLOVER_HOUR) {
    shifted.setUTCDate(shifted.getUTCDate() - 1);
  }
  return new Date(`${shifted.toISOString().slice(0, 10)}T00:00:00.000Z`);
}

/** "HH:MM" of a real instant in Bangkok time, for display. */
export function bangkokTimeLabel(at: Date): string {
  const total = bangkokMinutesOfDay(at);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Today's work date in Bangkok — what a check-in device means by "วันนี้". */
export function currentWorkDate(now: Date = new Date()): Date {
  return workDateFor(now);
}

interface ShiftWindow {
  openTime: string;
  closeTime: string;
  halfDayStartTime: string;
}

/** When this particular shift is expected to start/end, in minutes since
 * midnight. A PT half-day starts at the branch's halfDayStartTime instead of
 * its opening time — that's the whole meaning of ShiftLength.HALF_DAY
 * ("เข้า 15:00 ถึงปิดร้าน"). */
export function shiftWindowMinutes(branch: ShiftWindow, shiftLength: ShiftLength) {
  const start = parseHhMm(shiftLength === "HALF_DAY" ? branch.halfDayStartTime : branch.openTime);
  const end = parseHhMm(branch.closeTime);
  return { start, end };
}

/** Minutes late for an IN punch: 0 when on time or inside the grace period,
 * null when we have no shift to judge against (no schedule for that day, or an
 * unparseable branch time). Null and 0 are deliberately different — one means
 * "not measured", the other "measured, and they were fine". */
export function lateMinutesFor(at: Date, startMinutes: number | null): number | null {
  if (startMinutes === null) return null;
  const diff = bangkokMinutesOfDay(at) - startMinutes;
  return diff > LATE_GRACE_MINUTES ? diff : 0;
}

/** Mirror of lateMinutesFor for an OUT punch: how many minutes before closing
 * they left, 0 if they stayed to (or past) the end. */
export function earlyOutMinutesFor(at: Date, endMinutes: number | null): number | null {
  if (endMinutes === null) return null;
  const diff = endMinutes - bangkokMinutesOfDay(at);
  return diff > EARLY_OUT_GRACE_MINUTES ? diff : 0;
}

/** What HR sees in the "วันนี้" column. Derived from punches every time it's
 * displayed — never stored — so the summary can't drift away from the evidence
 * behind it. */
export type AttendanceState =
  | "PRESENT" // punched in on time (and possibly out already)
  | "LATE" // punched in past the grace period
  | "ABSENT" // scheduled to work, no IN punch at all
  | "MISSING_OUT" // punched in, shift is over, never punched out
  | "OFF"; // not scheduled today — nothing to expect

export const ATTENDANCE_STATE_LABEL: Record<AttendanceState, string> = {
  PRESENT: "มา",
  LATE: "สาย",
  ABSENT: "ขาด",
  MISSING_OUT: "ไม่ได้สแกนออก",
  OFF: "หยุด/ไม่เข้ากะ",
};

interface DayPunches {
  firstIn: { at: Date; lateMinutes: number | null } | null;
  lastOut: { at: Date } | null;
}

/** Turn one person's punches for one day into the single word HR reads.
 * `shiftEnded` is what makes MISSING_OUT safe to report: while a shift is still
 * running there is nothing wrong with having no OUT punch yet. Use
 * shiftHasEnded() to compute it — a past date has always ended, whatever the
 * clock says right now. */
export function attendanceState(scheduled: boolean, punches: DayPunches, shiftEnded: boolean): AttendanceState {
  if (!punches.firstIn) return scheduled ? "ABSENT" : "OFF";
  if (!punches.lastOut && shiftEnded) return "MISSING_OUT";
  return (punches.firstIn.lateMinutes ?? 0) > 0 ? "LATE" : "PRESENT";
}

/** Has the shift on `workDate` finished? Any earlier work date has, by
 * definition; today's has only once the branch's closing time has passed. */
export function shiftHasEnded(workDate: Date, shiftEndMinutes: number | null, now: Date = new Date()): boolean {
  const today = currentWorkDate(now);
  if (workDate < today) return true;
  if (workDate > today) return false;
  return shiftEndMinutes !== null && bangkokMinutesOfDay(now) > shiftEndMinutes;
}

/** Reduce a day's raw punch rows to first-IN / last-OUT. Staff punch more than
 * twice a day often enough (break, split shift, a device retry) that "the
 * first one in and the last one out" is the only reading that survives it. */
export function summarizeDay<T extends { direction: "IN" | "OUT"; at: Date; lateMinutes?: number | null }>(
  punches: T[]
): DayPunches {
  let firstIn: T | null = null;
  let lastOut: T | null = null;
  for (const p of punches) {
    if (p.direction === "IN") {
      if (!firstIn || p.at < firstIn.at) firstIn = p;
    } else if (!lastOut || p.at > lastOut.at) {
      lastOut = p;
    }
  }
  return {
    firstIn: firstIn ? { at: firstIn.at, lateMinutes: firstIn.lateMinutes ?? null } : null,
    lastOut: lastOut ? { at: lastOut.at } : null,
  };
}
