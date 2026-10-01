import { prisma } from "@/lib/prisma";
import { currentWorkDate } from "@/lib/attendance";

/** "YYYY-MM-DD" → the UTC-midnight Date every other date in this app uses. */
export function parseDateKey(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

/** A branch is closed on `date` once that date reaches its closedFrom — the
 * closing day itself already counts as closed (HR picks "ปิดตั้งแต่วันไหน"). */
export function isBranchClosedOn(branch: { closedFrom: Date | null }, date: Date): boolean {
  return branch.closedFrom != null && date.getTime() >= branch.closedFrom.getTime();
}

/** False before an upcoming branch's opening day ("กำลังจะเปิด") and from its
 * closing day on — the one test for "does this shop operate on `date`". */
export function isBranchOpenOn(branch: { opensFrom: Date | null; closedFrom: Date | null }, date: Date): boolean {
  if (branch.opensFrom != null && date.getTime() < branch.opensFrom.getTime()) return false;
  return !isBranchClosedOn(branch, date);
}

/** isActive for a branch closing from `closedFrom`: a past/today date closes it
 * now, a future one leaves it open until applyScheduledBranchClosures() reaches it. */
export function isActiveForClosedFrom(closedFrom: Date | null, today: Date = currentWorkDate()): boolean {
  return closedFrom == null || closedFrom.getTime() > today.getTime();
}

/** Flips branches whose scheduled closing day has arrived. Every branch list
 * (roster, schedule, check-in) already filters on isActive, so doing this once
 * a day — nightly cron, plus whenever the branch page opens — is enough;
 * nothing has to re-derive closedFrom at read time. */
export async function applyScheduledBranchClosures(): Promise<string[]> {
  const due = await prisma.branch.findMany({
    where: { isActive: true, closedFrom: { lte: currentWorkDate() } },
    select: { id: true, code: true },
  });
  if (due.length === 0) return [];
  await prisma.branch.updateMany({ where: { id: { in: due.map((b) => b.id) } }, data: { isActive: false } });
  return due.map((b) => b.code);
}
