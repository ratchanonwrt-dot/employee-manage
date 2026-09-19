import { prisma } from "@/lib/prisma";

/** Finding a branch from whatever a shop types on the pairing screen.
 *
 * The identifier staff actually know is the branch's login account — the same
 * one they sign into IMS and the CRM with, one per branch. That's what they
 * type. The branch code (PARAGON, TAOPOON, LPO2) is accepted too, since it is
 * shared with POS and is far shorter than an email; either gets them in.
 *
 * Matching ignores case and every non-alphanumeric character, so a dropped dot
 * in an email, a lowercase code, or the stray spaces a few real codes carry
 * from POS ("CENTRAL RAMA 2 5") all still land. There are a few dozen branches;
 * comparing them in memory costs nothing and removes a whole category of "why
 * won't it accept our login" calls. */

function normalize(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export interface BranchForCheckIn {
  id: string;
  code: string;
  name: string;
  /** Where the pairing OTP goes. Null means HR hasn't recorded the shop's
   * phone yet, and pairing can't proceed — deliberately, since that number is
   * the only thing tying a pairing to the physical shop. */
  phone: string | null;
  isActive: boolean;
  checkInEnabled: boolean;
  /** The branch's IMS/CRM login email — the password typed at pairing is checked against the IMS with it. */
  checkInLoginId: string | null;
}

export async function findBranchByTypedCode(typed: string): Promise<BranchForCheckIn | null> {
  const wanted = normalize(typed);
  if (!wanted) return null;

  const branches = await prisma.branch.findMany({
    select: {
      id: true,
      code: true,
      name: true,
      phone: true,
      isActive: true,
      checkInEnabled: true,
      checkInLoginId: true,
    },
  });

  // Login account first: it's the identifier staff were told to use, so an
  // unlucky collision with some branch's code should never win over it.
  const byLogin = branches.find((b) => b.checkInLoginId && normalize(b.checkInLoginId) === wanted);
  if (byLogin) return byLogin;

  return branches.find((b) => normalize(b.code) === wanted) ?? null;
}
