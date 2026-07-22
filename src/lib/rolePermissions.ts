import { cache } from "react";
import type { StaffRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { PERMISSION_KEYS } from "@/lib/permissions";

// Cosmetic ordering only (e.g. sorting a role <select>) — no longer used for
// any access decision. Access decisions are: the Permission Matrix (per
// role, per key) for regular actions, and the isSuperAdmin flag (see below)
// for the two meta-capabilities.
export const ROLE_RANK: Record<StaffRole, number> = { MANAGER: 1, HR: 2, OFFICER: 3 };

export const ROLE_LABEL: Record<StaffRole, string> = {
  MANAGER: "Manager (สูงสุด)",
  HR: "HR",
  OFFICER: "Officer",
};

export const ALL_ROLES: StaffRole[] = ["MANAGER", "HR", "OFFICER"];

/** The caller's full { permissionKey: allowed } map. Cached per request
 * (React cache()) so multiple components/routes share one DB round trip.
 * The super admin always gets every key true — a single account that can
 * always do everything, immune to anything the matrix gets configured to. */
export const getPermissionMap = cache(async (role: StaffRole, isSuperAdmin = false): Promise<Record<string, boolean>> => {
  if (isSuperAdmin) return Object.fromEntries(PERMISSION_KEYS.map((k) => [k, true]));
  const rows = await prisma.rolePermission.findMany({ where: { role } });
  return Object.fromEntries(rows.map((r) => [r.key, r.allowed]));
});

export function hasPermission(map: Record<string, boolean>, key: string): boolean {
  return map[key] === true; // fail-closed: a missing/unseeded key is never allowed
}

/** Session guard + permission check in one call, for API routes. */
export async function requirePermission(key: string) {
  const staff = await requireStaff();
  if (!staff) return null;
  const map = await getPermissionMap(staff.role, staff.isSuperAdmin);
  return hasPermission(map, key) ? staff : null;
}

// Meta-capability #1 — hardcoded, NOT matrix-configurable, tied to the single
// isSuperAdmin flag rather than any role: only the one designated super-admin
// account may manage UserAccount records at all (create/edit/deactivate any
// account, including other MANAGER accounts). This is deliberately NOT
// settable through the app itself — see the schema comment on isSuperAdmin.
export function canManageAccount(actorIsSuperAdmin: boolean): boolean {
  return actorIsSuperAdmin;
}

/** Can this account reach the accounts page/list at all? (super admin only) */
export function canAccessAccounts(isSuperAdmin: boolean): boolean {
  return isSuperAdmin;
}

// Meta-capability #2 — hardcoded, super admin only, to prevent any lockout scenario.
export function canEditPermissionMatrix(isSuperAdmin: boolean): boolean {
  return isSuperAdmin;
}
