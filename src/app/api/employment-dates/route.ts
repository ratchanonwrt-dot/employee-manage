import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";

function toDateKey(d: Date | null) {
  return d ? d.toISOString().slice(0, 10) : null;
}

export async function GET() {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const permissionMap = await getPermissionMap(staff.role);
  const canEditBranch = hasPermission(permissionMap, "employee.edit.employmentDates");
  const canEditFactory = hasPermission(permissionMap, "factory.employee.edit.employmentDates");
  const canEditOffice = hasPermission(permissionMap, "office.employee.edit.employmentDates");
  if (!canEditBranch && !canEditFactory && !canEditOffice) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const [branchEmployees, factoryEmployees, officeEmployees] = await Promise.all([
    canEditBranch
      ? prisma.employee.findMany({
          select: { id: true, name: true, employeeType: true, isActive: true, hireDate: true, resignDate: true, branch: { select: { name: true } } },
          orderBy: [{ isActive: "desc" }, { name: "asc" }],
        })
      : Promise.resolve([]),
    canEditFactory
      ? prisma.factoryEmployee.findMany({
          select: { id: true, name: true, position: true, isActive: true, hireDate: true, resignDate: true },
          orderBy: [{ isActive: "desc" }, { name: "asc" }],
        })
      : Promise.resolve([]),
    canEditOffice
      ? prisma.officeEmployee.findMany({
          select: { id: true, name: true, position: true, isActive: true, hireDate: true, resignDate: true },
          orderBy: [{ isActive: "desc" }, { name: "asc" }],
        })
      : Promise.resolve([]),
  ]);

  return NextResponse.json({
    canEditBranch,
    canEditFactory,
    canEditOffice,
    branchEmployees: branchEmployees.map((e) => ({
      id: e.id,
      name: e.name,
      employeeType: e.employeeType,
      isActive: e.isActive,
      branchName: e.branch?.name ?? null,
      hireDate: toDateKey(e.hireDate),
      resignDate: toDateKey(e.resignDate),
    })),
    factoryEmployees: factoryEmployees.map((e) => ({
      id: e.id,
      name: e.name,
      position: e.position,
      isActive: e.isActive,
      hireDate: toDateKey(e.hireDate),
      resignDate: toDateKey(e.resignDate),
    })),
    officeEmployees: officeEmployees.map((e) => ({
      id: e.id,
      name: e.name,
      position: e.position,
      isActive: e.isActive,
      hireDate: toDateKey(e.hireDate),
      resignDate: toDateKey(e.resignDate),
    })),
  });
}
