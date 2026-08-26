import type { EmployeeType, ShiftLength, Weekday, ShiftStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { resolveForDate } from "@/lib/shiftCoverage";
import { shiftWindowMinutes } from "@/lib/attendance";

/** Who the check-in tablet at one branch should offer, for one work date.
 *
 * Two lists, not one. `scheduled` is what the roster says — the names staff
 * normally tap. `others` exists because reality outruns the schedule: someone
 * gets called in to cover and nobody records the override until the next
 * morning. Blocking that person from punching would mean losing the very
 * evidence this system exists to collect, so they can still check in from the
 * "ไม่พบชื่อ" list — and the punch is marked unscheduled for HR to reconcile.
 *
 * Both lists are still restricted to people who could plausibly work here
 * (home branch, allowed-branch list, or a rotating employee at a rotatable
 * branch), so one branch's tablet can never punch in another branch's staff. */

export interface RosterEntry {
  employeeId: string;
  name: string;
  employeeType: EmployeeType;
  scheduled: boolean;
  shiftLength: ShiftLength;
  /** Expected start of this shift, minutes since Bangkok midnight — null when
   * the branch's openTime/halfDayStartTime can't be parsed. */
  expectedStartMinutes: number | null;
  expectedEndMinutes: number | null;
}

interface BranchTimes {
  id: string;
  canRotate: boolean;
  openTime: string;
  closeTime: string;
  halfDayStartTime: string;
  ptOpenTime?: string | null;
}

export interface BranchRoster {
  scheduled: RosterEntry[];
  others: RosterEntry[];
}

export async function loadBranchRoster(branch: BranchTimes, workDate: Date): Promise<BranchRoster> {
  const [employees, assignments, overrides] = await Promise.all([
    prisma.employee.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        employeeType: true,
        branchId: true,
        hireDate: true,
        resignDate: true,
        checkInStartTimeOverride: true,
        allowedBranches: { select: { branchId: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.weeklyShiftAssignment.findMany(),
    prisma.dailyShiftOverride.findMany({ where: { date: workDate } }),
  ]);

  const overrideByEmployee = new Map(overrides.map((o) => [o.employeeId, o]));
  const weeklyByEmployee = new Map<
    string,
    Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null; shiftLength: ShiftLength }>>
  >();
  for (const a of assignments) {
    const m = weeklyByEmployee.get(a.employeeId) ?? {};
    m[a.day] = { status: a.status, branchId: a.branchId, shiftLength: a.shiftLength };
    weeklyByEmployee.set(a.employeeId, m);
  }

  const entry = (
    e: (typeof employees)[number],
    scheduled: boolean,
    shiftLength: ShiftLength
  ): RosterEntry => {
    const { start, end } = shiftWindowMinutes(branch, shiftLength, {
      employeeType: e.employeeType,
      checkInStartTimeOverride: e.checkInStartTimeOverride,
    });
    return {
      employeeId: e.id,
      name: e.name,
      employeeType: e.employeeType,
      scheduled,
      shiftLength,
      expectedStartMinutes: start,
      expectedEndMinutes: end,
    };
  };

  // Someone who hasn't started yet or has already resigned is not offered at
  // all — the same [hireDate, resignDate] window payroll uses.
  const employed = employees.filter(
    (e) => !(e.hireDate && workDate < e.hireDate) && !(e.resignDate && workDate > e.resignDate)
  );

  const scheduled: RosterEntry[] = [];
  const others: RosterEntry[] = [];

  for (const e of employed) {
    const resolved = resolveForDate(workDate, weeklyByEmployee.get(e.id) ?? {}, overrideByEmployee.get(e.id) ?? null);
    if (resolved.status === "WORKING" && resolved.branchId === branch.id) {
      scheduled.push(entry(e, true, resolved.shiftLength));
      continue;
    }
    // Scheduled to work somewhere ELSE today: never offer them here. A real
    // last-minute branch swap is an override, which HR records — and until
    // they do, punching in at two branches on one day is exactly the kind of
    // record this system must not manufacture on its own.
    if (resolved.status === "WORKING") continue;

    const eligible =
      e.branchId === branch.id ||
      e.allowedBranches.some((a) => a.branchId === branch.id) ||
      (e.employeeType === "ROTATING" && branch.canRotate);
    if (eligible) others.push(entry(e, false, "FULL_DAY"));
  }

  return { scheduled, others };
}

/** The one entry a punch is about, from either list — the punch route needs the
 * shift window to judge lateness, and needs to reject anyone in neither list. */
export function findRosterEntry(roster: BranchRoster, employeeId: string): RosterEntry | null {
  return (
    roster.scheduled.find((r) => r.employeeId === employeeId) ??
    roster.others.find((r) => r.employeeId === employeeId) ??
    null
  );
}
