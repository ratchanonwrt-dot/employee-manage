import { cache } from "react";
import type { StaffRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { PERMISSION_KEYS, hasPermission } from "@/lib/permissions";

// Server-only module (imports prisma + the session). Client components must
// import hasPermission from "@/lib/permissions" instead — importing this file
// from a "use client" component silently drags the whole Prisma client and
// next-auth into the browser bundle (that once cost ~900 KB per page).
export { hasPermission };

// Rank governs display/sort order only. Access decisions are: the Permission
// Matrix (per role, per key) for regular actions, and role === "MASTER" for
// the two meta-capabilities below — those two are hardcoded, never
// matrix-configurable, so nobody can lock everyone else out.
export const ROLE_RANK: Record<StaffRole, number> = { MASTER: 1, MANAGER: 2, SUPERVISOR: 3, HR: 4, OFFICER: 5 };

export const ROLE_LABEL: Record<StaffRole, string> = {
  MASTER: "Master (สูงสุด)",
  MANAGER: "Manager",
  SUPERVISOR: "Supervisor",
  HR: "HR",
  OFFICER: "Officer",
};

export const ALL_ROLES: StaffRole[] = ["MASTER", "MANAGER", "SUPERVISOR", "HR", "OFFICER"];

/** The caller's full { permissionKey: allowed } map. Cached per request
 * (React cache()) so multiple components/routes share one DB round trip.
 * MASTER always gets every key true — immune to anything the matrix gets
 * configured to, so it can never accidentally lock itself out. */
export const getPermissionMap = cache(async (role: StaffRole): Promise<Record<string, boolean>> => {
  if (role === "MASTER") return Object.fromEntries(PERMISSION_KEYS.map((k) => [k, true]));
  const rows = await prisma.rolePermission.findMany({ where: { role } });
  return Object.fromEntries(rows.map((r) => [r.key, r.allowed]));
});

/** Session guard + permission check in one call, for API routes. */
export async function requirePermission(key: string) {
  const staff = await requireStaff();
  if (!staff) return null;
  const map = await getPermissionMap(staff.role);
  return hasPermission(map, key) ? staff : null;
}

// Meta-capability #1 — hardcoded, NOT matrix-configurable: only MASTER may
// manage UserAccount records at all (create/edit/deactivate any account,
// including other MASTER accounts). No other role can touch accounts.
export function canManageAccount(actorRole: StaffRole): boolean {
  return actorRole === "MASTER";
}

/** Can this role reach the accounts page/list at all? (MASTER only) */
export function canAccessAccounts(role: StaffRole): boolean {
  return role === "MASTER";
}

// Meta-capability #2 — hardcoded, MASTER only, to prevent any lockout scenario.
export function canEditPermissionMatrix(role: StaffRole): boolean {
  return role === "MASTER";
}
