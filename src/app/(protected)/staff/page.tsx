import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import AddStaffForm from "@/components/AddStaffForm";
import StaffRow from "@/components/StaffRow";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";

export default async function StaffPage({ searchParams }: { searchParams: { resigned?: string } }) {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const showResigned = searchParams.resigned === "1";
  const permissions = await getPermissionMap(role);

  const [staffList, activeCount, resignedCount, branches, rooms] = await Promise.all([
    prisma.employee.findMany({
      where: { isActive: !showResigned },
      include: { branch: true, allowedBranches: { select: { branchId: true } }, room: { select: { roomNumber: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.employee.count({ where: { isActive: true } }),
    prisma.employee.count({ where: { isActive: false } }),
    prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    prisma.staffRoom.findMany({ where: { isActive: true }, orderBy: { roomNumber: "asc" } }),
  ]);

  const counts = {
    rotating: staffList.filter((s) => s.employeeType === "ROTATING").length,
    fixed: staffList.filter((s) => s.employeeType === "FIXED").length,
    partTime: staffList.filter((s) => s.employeeType === "PART_TIME").length,
  };

  return (
    <div>
      <h1 className="mb-2 text-2xl font-extrabold text-gray-800">{showResigned ? "พนักงานที่ลาออกแล้ว" : "จัดการพนักงาน"}</h1>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-brand-100 px-3 py-1 text-sm font-bold text-brand-700">ทั้งหมด {staffList.length} คน</span>
        {!showResigned && (
          <>
            <span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-bold text-blue-700">1 หอ/สลับได้ {counts.rotating}</span>
            <span className="rounded-full bg-gray-100 px-3 py-1 text-sm font-bold text-gray-600">2 ตายตัว {counts.fixed}</span>
            <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-700">PT {counts.partTime}</span>
          </>
        )}
        <Link
          href={showResigned ? "/staff" : "/staff?resigned=1"}
          className="ml-auto rounded-full bg-gray-100 px-3 py-1 text-sm font-bold text-gray-600 hover:bg-gray-200"
        >
          {showResigned ? `← กลับไปพนักงานปัจจุบัน (${activeCount})` : `พนักงานที่ลาออกแล้ว (${resignedCount})`}
        </Link>
      </div>

      {!showResigned && hasPermission(permissions, "employee.create") && <AddStaffForm branches={branches} rooms={rooms} />}

      <div className="mt-6 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">ชื่อ</th>
              <th className="px-4 py-3">สาขาประจำ</th>
              <th className="px-4 py-3">ประเภท</th>
              <th className="px-4 py-3">เงินเดือน</th>
              <th className="px-4 py-3">ค่ารถ/เที่ยว</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {staffList.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-400">
                  {showResigned ? "ไม่มีพนักงานที่ลาออก" : "ยังไม่มีพนักงาน"}
                </td>
              </tr>
            ) : (
              staffList.map((s) => (
                <StaffRow
                  key={s.id}
                  staff={{
                    ...s,
                    salary: s.salary != null ? Number(s.salary) : null,
                    transportPerTrip: s.transportPerTrip != null ? Number(s.transportPerTrip) : null,
                    allowedBranchIds: s.allowedBranches.map((p) => p.branchId),
                  }}
                  branches={branches}
                  rooms={rooms}
                  permissions={permissions}
                  canViewDetail={hasPermission(permissions, "report.staffDetail.view")}
                  showResigned={showResigned}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
