import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import type { StaffRole } from "@prisma/client";

/** Server-side guard for API routes/pages: returns the logged-in account's
 * session info (not an Employee — most employees never log in), or null if
 * nobody's logged in. What a role can actually *do* is a Permission Matrix
 * question (see rolePermissions.ts), not something this guard decides. */
export async function requireStaff() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return null;
  return {
    accountId: session.user.accountId!,
    role: session.user.role as StaffRole,
    isSuperAdmin: session.user.isSuperAdmin ?? false,
  };
}
