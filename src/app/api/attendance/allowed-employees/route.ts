import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";

/** Read-only view of "who can check in at this branch, and why" — home branch,
 * the manually-granted `EmployeeAllowedBranch` list, or ROTATING at a branch
 * that accepts rotating staff. This mirrors `loadBranchRoster`'s eligibility
 * rule exactly, so what HR sees here always matches what the tablet's
 * "ไม่พบชื่อของคุณ?" fallback would actually offer.
 *
 * No mutation lives here — adding or removing someone is just a full-array
 * PATCH to `/api/staff/[id]`'s existing `allowedBranchIds`, so a new manual
 * entry gets the same `EmployeeChangeLog` audit trail as any other edit,
 * with no separate history feature to build. */

export async function GET(req: NextRequest) {
  const staff = await requirePermission("attendance.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const branches = await prisma.branch.findMany({
    where: { isActive: true },
    select: { id: true, code: true, name: true, canRotate: true },
    orderBy: { code: "asc" },
  });

  const branchId = req.nextUrl.searchParams.get("branchId");
  if (!branchId) return NextResponse.json({ branches, eligible: [], pickable: [] });

  const branch = branches.find((b) => b.id === branchId);
  if (!branch) return NextResponse.json({ error: "ไม่พบสาขา" }, { status: 404 });

  const employees = await prisma.employee.findMany({
    where: { isActive: true },
    select: {
      id: true,
      name: true,
      employeeType: true,
      branchId: true,
      allowedBranches: { select: { branchId: true } },
    },
    orderBy: { name: "asc" },
  });

  const eligible: {
    employeeId: string;
    name: string;
    employeeType: string;
    allowedBranchIds: string[];
    via: ("home" | "allowed" | "rotating")[];
  }[] = [];
  const pickable: { employeeId: string; name: string; employeeType: string; allowedBranchIds: string[] }[] = [];

  for (const e of employees) {
    const allowedBranchIds = e.allowedBranches.map((a) => a.branchId);
    const via: ("home" | "allowed" | "rotating")[] = [];
    if (e.branchId === branch.id) via.push("home");
    if (allowedBranchIds.includes(branch.id)) via.push("allowed");
    if (e.employeeType === "ROTATING" && branch.canRotate) via.push("rotating");

    if (via.length) {
      eligible.push({ employeeId: e.id, name: e.name, employeeType: e.employeeType, allowedBranchIds, via });
    } else {
      pickable.push({ employeeId: e.id, name: e.name, employeeType: e.employeeType, allowedBranchIds });
    }
  }

  return NextResponse.json({ branches, eligible, pickable });
}
