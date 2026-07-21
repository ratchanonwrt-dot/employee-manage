import type { Weekday, ShiftStatus } from "@prisma/client";

export const WEEKDAYS: Weekday[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

/** Flat OT bonus (baht/day) for permanent staff (ROTATING/FIXED) called in on a day
 * their weekly pattern says should be OFF. Part-time staff are already paid per day
 * worked, so they don't get this on top. */
export const OT_RATE_PER_DAY = 500;

export const weekdayLabel: Record<Weekday, string> = {
  MON: "จันทร์",
  TUE: "อังคาร",
  WED: "พุธ",
  THU: "พฤหัส",
  FRI: "ศุกร์",
  SAT: "เสาร์",
  SUN: "อาทิตย์",
};

export const statusLabel: Record<ShiftStatus, string> = {
  WORKING: "ทำงาน",
  OFF: "หยุด",
  AVAILABLE: "ว่าง",
  NOT_SCHEDULED: "ไม่เข้ากะ",
};

/** Mirrors Excel WEEKDAY(date, 2): Monday-first. Uses UTC because every date in
 * this app is a UTC-midnight value (@db.Date / datesOfMonth). */
export function getWeekday(date: Date): Weekday {
  const jsDay = date.getUTCDay(); // 0=Sun
  return WEEKDAYS[(jsDay + 6) % 7];
}

interface BranchRequirements {
  monRequired: number;
  tueRequired: number;
  wedRequired: number;
  thuRequired: number;
  friRequired: number;
  satRequired: number;
  sunRequired: number;
}

export function requiredFor(branch: BranchRequirements, day: Weekday): number {
  switch (day) {
    case "MON": return branch.monRequired;
    case "TUE": return branch.tueRequired;
    case "WED": return branch.wedRequired;
    case "THU": return branch.thuRequired;
    case "FRI": return branch.friRequired;
    case "SAT": return branch.satRequired;
    case "SUN": return branch.sunRequired;
  }
}

export interface CoverageCell {
  branchId: string;
  branchName: string;
  required: number;
  actual: number;
  /** "ครบ" | "ขาด N" | "เกิน N" — same wording as the source spreadsheet */
  status: string;
  shortage: number; // >0 when understaffed
}

interface AssignmentLike {
  staffId?: string;
  day?: Weekday;
  status: ShiftStatus;
  branchId: string | null;
}

/** Coverage for one weekday: for each branch, count WORKING assignments vs required. */
export function computeCoverage<B extends BranchRequirements & { id: string; name: string }>(
  branches: B[],
  assignments: AssignmentLike[],
  day: Weekday
): CoverageCell[] {
  const dayAssignments = assignments.filter(
    (a) => (a.day === undefined || a.day === day) && a.status === "WORKING" && a.branchId
  );
  return branches.map((b) => {
    const required = requiredFor(b, day);
    const actual = dayAssignments.filter((a) => a.branchId === b.id).length;
    const diff = actual - required;
    return {
      branchId: b.id,
      branchName: b.name,
      required,
      actual,
      status: diff === 0 ? "ครบ" : diff < 0 ? `ขาด ${-diff}` : `เกิน ${diff}`,
      shortage: Math.max(0, -diff),
    };
  });
}

export interface ResolvedShift {
  status: ShiftStatus;
  branchId: string | null;
  fromOverride: boolean;
}

/**
 * Resolve what one staff member is doing on a specific calendar date:
 * a DailyShiftOverride for that exact date wins; otherwise fall back to the
 * weekly pattern for that date's weekday; no pattern row = NOT_SCHEDULED.
 */
export function resolveForDate(
  date: Date,
  weeklyByDay: Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null }>>,
  override?: { status: ShiftStatus; branchId: string | null } | null
): ResolvedShift {
  if (override) return { status: override.status, branchId: override.branchId, fromOverride: true };
  const pattern = weeklyByDay[getWeekday(date)];
  if (pattern) return { status: pattern.status, branchId: pattern.branchId, fromOverride: false };
  return { status: "NOT_SCHEDULED", branchId: null, fromOverride: false };
}

/** All dates of a month given "YYYY-MM". Dates are UTC-midnight to match @db.Date storage. */
export function datesOfMonth(month: string): Date[] {
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => new Date(Date.UTC(y, m - 1, i + 1)));
}

export function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}
