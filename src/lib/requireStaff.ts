import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

type StaffRole = "SUPER_ADMIN" | "BRANCH_MANAGER";

/** Server-side guard for API routes: returns the logged-in account's session info
 * (not an Employee — most employees never log in), or null if the caller isn't
 * logged in / doesn't have one of the allowed roles. */
export async function requireStaff(allowedRoles?: StaffRole[]) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return null;
  if (allowedRoles && !allowedRoles.includes(session.user.role as StaffRole)) return null;
  return {
    accountId: session.user.accountId!,
    role: session.user.role as StaffRole,
    branchId: session.user.branchId ?? null,
  };
}
