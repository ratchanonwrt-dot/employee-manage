import { prisma } from "@/lib/prisma";

/** Finding a branch by the code someone types on a shop tablet.
 *
 * The code is the one POS, IMS and CRM all share (PARAGON, TAOPOON, LPO2), so
 * staff already know it — but they know it as something they read off a POS
 * screen, not as an exact string. They will type it lowercase, and a few of the
 * real codes carry stray spaces from POS ("CENTRAL RAMA 2 5"), which nobody
 * reproduces reliably.
 *
 * So matching ignores case and every non-alphanumeric character. There are a
 * few dozen branches; comparing them in memory costs nothing and removes a
 * whole category of "why won't it accept our code" calls. */

function normalize(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export interface BranchForCheckIn {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  checkInEnabled: boolean;
}

export async function findBranchByTypedCode(typed: string): Promise<BranchForCheckIn | null> {
  const wanted = normalize(typed);
  if (!wanted) return null;

  const branches = await prisma.branch.findMany({
    select: { id: true, code: true, name: true, isActive: true, checkInEnabled: true },
  });

  return branches.find((b) => normalize(b.code) === wanted) ?? null;
}
