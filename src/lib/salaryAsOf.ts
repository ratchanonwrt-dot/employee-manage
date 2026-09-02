import { prisma } from "@/lib/prisma";
import { rangeEndCutoffTime, type EmployeeChangeLogLike } from "@/lib/payrollCalc";

type Model = "branch" | "factory" | "office";

/** Loads the change-log rows fieldValueAsOfRangeEnd needs to price a period
 * ending on rangeEnd at the right salary.
 *
 * Only employees with at least one change NOT yet in force for that period
 * need reconstructing (everyone else's current figure is correct), so this is
 * two cheap queries: find those employees — anyone with a change typed after
 * the period ended, or one explicitly aimed at a later งวด — then pull their
 * full UPDATE history so the "latest change in force" can be found. UPDATE
 * only: a CREATE's from-null means "the record didn't exist", not "salary was
 * null". Returns [] for a period that hasn't ended yet. */
export async function loadPostRangeChangeLogs(model: Model, rangeEnd: Date): Promise<EmployeeChangeLogLike[]> {
  const cutoff = rangeEndCutoffTime(rangeEnd);
  if (cutoff >= new Date()) return [];
  const delegate =
    model === "factory" ? prisma.factoryEmployeeChangeLog : model === "office" ? prisma.officeEmployeeChangeLog : prisma.employeeChangeLog;
  const select = { employeeId: true, createdAt: true, changes: true, effectiveFrom: true };

  const pending = await (delegate as typeof prisma.employeeChangeLog).findMany({
    where: { action: "UPDATE", OR: [{ createdAt: { gt: cutoff } }, { effectiveFrom: { gt: rangeEnd } }] },
    select: { employeeId: true },
    distinct: ["employeeId"],
  });
  if (pending.length === 0) return [];

  return (delegate as typeof prisma.employeeChangeLog).findMany({
    where: { action: "UPDATE", employeeId: { in: pending.map((p) => p.employeeId) } },
    select,
  });
}
