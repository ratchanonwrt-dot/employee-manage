import { cache } from "react";
import type { StaffRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";

// Rank governs exactly two things, kept hardcoded (never matrix-configurable)
// so nobody can lock everyone else out: who can manage whose UserAccount, and
// who can edit the Permission Matrix itself.
export const ROLE_RANK: Record<StaffRole, number> = { MANAGER: 1, HR: 2, OFFICER: 3 };

export const ROLE_LABEL: Record<StaffRole, string> = {
  MANAGER: "Manager (สูงสุด)",
  HR: "HR",
  OFFICER: "Officer",
};

export const ALL_ROLES: StaffRole[] = ["MANAGER", "HR", "OFFICER"];

/** The caller's full { permissionKey: allowed } map for their role. Cached per
 * request (React cache()) so multiple components/routes share one DB round trip. */
export const getPermissionMap = cache(async (role: StaffRole): Promise<Record<string, boolean>> => {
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
  const map = await getPermissionMap(staff.role);
  return hasPermission(map, key) ? staff : null;
}

// Meta-capability #1 — hardcoded, NOT matrix-configurable: only MANAGER (the
// "admin" tier) may manage UserAccount records at all — create, edit, or
// deactivate any account, including other MANAGER accounts. HR and OFFICER
// can never touch accounts, full stop.
export function canManageAccount(actorRole: StaffRole, _targetRole: StaffRole): boolean {
  return actorRole === "MANAGER";
}

/** Can this role reach the accounts page/list at all? (MANAGER only) */
export function canAccessAccounts(role: StaffRole): boolean {
  return role === "MANAGER";
}

// Meta-capability #2 — hardcoded, MANAGER only, to prevent any lockout scenario.
export function canEditPermissionMatrix(role: StaffRole): boolean {
  return role === "MANAGER";
}
