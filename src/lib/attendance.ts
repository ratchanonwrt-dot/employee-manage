import type { EmployeeType, ShiftLength } from "@prisma/client";

/** Grace period before an IN punch counts as "สาย". Company-wide, not
 * per-branch — the shift window itself is what differs between branches
 * (Branch.openTime / halfDayStartTime), not how forgiving we are. */
export const LATE_GRACE_MINUTES = 10;

/** Leaving more than this many minutes before closing counts as "ออกก่อน".
 * Same reasoning as the grace period above — one company-wide number. */
export const EARLY_OUT_GRACE_MINUTES = 15;

/** Fallback shift window for a factory worker whose team has no hours set.
 * Real hours live on FactoryTeam (some teams work days, some work nights). */
export const DEFAULT_FACTORY_START_TIME = "08:00";
export const DEFAULT_FACTORY_END_TIME = "17:00";

/** How early someone can turn up and still be counted against the shift that is
 * about to start rather than the one that just ended. This is what decides
 * which DAY a punch belongs to for a shift that wraps past midnight: a night
 * team starting 17:00 has its window open from 11:00, so their 05:00 punch-out
 * still lands on the day the shift began. */
export const SHIFT_EARLY_WINDOW_MINUTES = 6 * 60;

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

/** The Bangkok calendar date an instant falls on, as a UTC-midnight Date — the
 * same shape as every other @db.Date value in this app. */
export function bangkokDateOf(at: Date): Date {
  const shifted = new Date(at.getTime() + BANGKOK_OFFSET_MINUTES * 60_000);
  return new Date(`${shifted.toISOString().slice(0, 10)}T00:00:00.000Z`);
}

/** The work date a punch belongs to for BRANCH staff, whose shifts sit inside
 * one calendar day (mall hours). Anything before DAY_ROLLOVER_HOUR Bangkok time
 * is credited to the previous day — see the constant above. Factory punches use
 * shiftWorkDate() instead, because a night shift genuinely spans two dates. */
export function workDateFor(at: Date): Date {
  const shifted = new Date(at.getTime() + BANGKOK_OFFSET_MINUTES * 60_000);
  if (shifted.getUTCHours() < DAY_ROLLOVER_HOUR) {
    shifted.setUTCDate(shifted.getUTCDate() - 1);
  }
  return new Date(`${shifted.toISOString().slice(0, 10)}T00:00:00.000Z`);
}

/** Which shift a punch belongs to, by the date that shift STARTED — the answer
 * everyone gives when asked "which day did you work?", and the one payroll
 * needs so a night that begins on the 31st doesn't get paid in the next month.
 *
 * A shift's window opens SHIFT_EARLY_WINDOW_MINUTES before its start time and
 * runs until the next window opens. For a 17:00 night team the window opens at
 * 11:00, so both the 16:45 arrival and the 05:10 departure land on the same
 * date. For an 08:00 day team it opens at 02:00, so a 01:00 finish after
 * overtime still counts as the previous day's work rather than starting a new
 * one.
 *
 * A shift starting within the early window of midnight can't have its window
 * open on the previous date without wrapping, so the whole calendar day is
 * treated as one shift instead. */
export function shiftWorkDate(at: Date, startMinutes: number | null): Date {
  if (startMinutes === null) return workDateFor(at);

  const windowOpens = Math.max(0, startMinutes - SHIFT_EARLY_WINDOW_MINUTES);
  const date = bangkokDateOf(at);
  if (bangkokMinutesOfDay(at) >= windowOpens) return date;
  return new Date(date.getTime() - 86_400_000);
}

/** The real instants a shift on `workDate` is expected to run between.
 *
 * Returned as Dates rather than minutes-of-day on purpose: a wrapped shift
 * (17:00 -> 05:00) makes minute arithmetic silently wrong — 05:00 looks twelve
 * hours BEFORE 17:00 — while instants just work. */
export function shiftInstants(workDate: Date, startMinutes: number, endMinutes: number) {
  const startAt = new Date(workDate.getTime() + (startMinutes - BANGKOK_OFFSET_MINUTES) * 60_000);
  // A shift ending at or before it starts wraps to the next day. Equal times
  // mean a full 24 hours, not zero.
  const durationMinutes = (endMinutes - startMinutes + 1440) % 1440 || 1440;
  return { startAt, endAt: new Date(startAt.getTime() + durationMinutes * 60_000), durationMinutes };
}

export interface FactoryShiftSource {
  shiftStartTime?: string | null;
  shiftEndTime?: string | null;
  team?: { startTime: string; endTime: string } | null;
}

/** Which hours one factory worker is actually expected to keep: their own
 * override if set, otherwise their team's, otherwise the day-shift default.
 * Every caller resolves through here so the three layers can't drift apart. */
export function resolveFactoryShift(employee: FactoryShiftSource) {
  const startTime = employee.shiftStartTime ?? employee.team?.startTime ?? DEFAULT_FACTORY_START_TIME;
  const endTime = employee.shiftEndTime ?? employee.team?.endTime ?? DEFAULT_FACTORY_END_TIME;
  return {
    startTime,
    endTime,
    startMinutes: parseHhMm(startTime),
    endMinutes: parseHhMm(endTime),
    /** True when this person's hours come from their own override, not the team. */
    perPerson: Boolean(employee.shiftStartTime || employee.shiftEndTime),
  };
}

/** Minutes late measured against a real expected-start instant. Same
 * null-vs-zero meaning as lateMinutesFor: null = not measured, 0 = on time. */
export function lateMinutesAgainst(at: Date, expectedStartAt: Date | null): number | null {
  if (!expectedStartAt) return null;
  const diff = Math.round((at.getTime() - expectedStartAt.getTime()) / 60_000);
  return diff > LATE_GRACE_MINUTES ? diff : 0;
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
  /** PT staff's full-day start time, when it genuinely differs from openTime
   * at this branch. Null = PT follows openTime like everyone else. */
  ptOpenTime?: string | null;
}

interface ShiftWindowEmployee {
  employeeType: EmployeeType;
  /** This one person's own start time, overriding both openTime and
   * ptOpenTime. Null = follow the branch as usual. */
  checkInStartTimeOverride?: string | null;
}

/** Which "HH:MM" decides whether a FULL_DAY shift is late for this person: their
 * own override first, then (for PART_TIME) the branch's PT-specific open time,
 * then the branch's normal open time. Every caller resolves through here so the
 * three layers can't drift apart — same shape as resolveFactoryShift above. */
function resolveShiftStartTime(branch: ShiftWindow, shiftLength: ShiftLength, employee?: ShiftWindowEmployee): string {
  if (shiftLength === "HALF_DAY") return branch.halfDayStartTime;
  if (employee?.checkInStartTimeOverride) return employee.checkInStartTimeOverride;
  if (employee?.employeeType === "PART_TIME" && branch.ptOpenTime) return branch.ptOpenTime;
  return branch.openTime;
}

/** When this particular shift is expected to start/end, in minutes since
 * midnight. A PT half-day starts at the branch's halfDayStartTime instead of
 * its opening time — that's the whole meaning of ShiftLength.HALF_DAY
 * ("เข้า 15:00 ถึงปิดร้าน"). `employee` is optional only so call sites that
 * merely need the closing time (unaffected by any of this) don't have to
 * fetch it. */
export function shiftWindowMinutes(branch: ShiftWindow, shiftLength: ShiftLength, employee?: ShiftWindowEmployee) {
  const start = parseHhMm(resolveShiftStartTime(branch, shiftLength, employee));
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
  | "EXEMPT" // scheduled at a branch that doesn't do check-in — working, nothing to scan
  | "OFF"; // not scheduled today — nothing to expect

export const ATTENDANCE_STATE_LABEL: Record<AttendanceState, string> = {
  PRESENT: "มา",
  LATE: "สาย",
  ABSENT: "ขาด",
  MISSING_OUT: "ไม่ได้สแกนออก",
  EXEMPT: "ไม่ต้องเช็คอิน",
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
 * clock says right now.
 *
 * `checkInRequired` is false for a branch that doesn't do check-in at all
 * (Branch.checkInEnabled off): missing punches there mean nothing was ever
 * expected, not that anyone failed to show up. Real punches still win — if
 * someone did scan, report what actually happened. */
export function attendanceState(
  scheduled: boolean,
  punches: DayPunches,
  shiftEnded: boolean,
  checkInRequired = true
): AttendanceState {
  if (!punches.firstIn) return scheduled ? (checkInRequired ? "ABSENT" : "EXEMPT") : "OFF";
  if (!punches.lastOut && shiftEnded) return checkInRequired ? "MISSING_OUT" : "EXEMPT";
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
