import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";

/** Who can work at this branch, grouped the way the branch page shows it:
 * home staff, everyone named at it (EmployeeAllowedBranch — any type, หอ
 * included), and whether every หอ (ROTATING) person can go via canRotate.
 *
 * Read-only: naming/un-naming someone is a full-array PATCH of
 * `/api/staff/[id]` allowedBranchIds, so it lands in that employee's normal
 * change history and keeps the employee.edit.allowedBranches permission. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const branch = await prisma.branch.findUnique({ where: { id: params.id }, select: { id: true, canRotate: true } });
  if (!branch) return NextResponse.json({ error: "ไม่พบสาขา" }, { status: 404 });

  const employees = await prisma.employee.findMany({
    where: { isActive: true },
    select: { id: true, name: true, employeeType: true, branchId: true, allowedBranches: { select: { branchId: true } } },
    orderBy: { name: "asc" },
  });

  const toItem = (e: (typeof employees)[number]) => ({
    id: e.id,
    name: e.name.trim(),
    employeeType: e.employeeType,
    allowedBranchIds: e.allowedBranches.map((a) => a.branchId),
  });
  const home = employees.filter((e) => e.branchId === branch.id).map(toItem);
  const named = employees
    .filter((e) => e.branchId !== branch.id && e.allowedBranches.some((a) => a.branchId === branch.id))
    .map(toItem);
  const pickable = employees
    .filter((e) => e.branchId !== branch.id && !e.allowedBranches.some((a) => a.branchId === branch.id))
    .map(toItem);
  const rotatingCount = employees.filter((e) => e.employeeType === "ROTATING").length;

  return NextResponse.json({ canRotate: branch.canRotate, rotatingCount, home, named, pickable });
}
