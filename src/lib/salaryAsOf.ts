import { prisma } from "@/lib/prisma";
import { rangeEndCutoffTime, type EmployeeChangeLogLike } from "@/lib/payrollCalc";

/** Loads the change-log rows needed to reconstruct salaries as they stood at
 * the end of a payroll range's last day (see fieldValueAsOfRangeEnd) — a raise
 * typed after a period already ended is a base adjustment going forward and
 * must not bounce that period's not-yet-closed pay. Returns [] for a range
 * that hasn't ended yet: nothing can have been typed "after" it. UPDATE-action
 * logs only — a CREATE's from-null means "record didn't exist", not "salary
 * was null". */
export async function loadPostRangeChangeLogs(model: "branch" | "factory" | "office", rangeEnd: Date): Promise<EmployeeChangeLogLike[]> {
  const cutoff = rangeEndCutoffTime(rangeEnd);
  if (cutoff >= new Date()) return [];
  const where = { action: "UPDATE", createdAt: { gt: cutoff } };
  const select = { employeeId: true, createdAt: true, changes: true };
  if (model === "factory") return prisma.factoryEmployeeChangeLog.findMany({ where, select });
  if (model === "office") return prisma.officeEmployeeChangeLog.findMany({ where, select });
  return prisma.employeeChangeLog.findMany({ where, select });
}
