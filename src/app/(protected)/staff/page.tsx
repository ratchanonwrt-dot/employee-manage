import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import AddStaffForm from "@/components/AddStaffForm";
import StaffRow from "@/components/StaffRow";

export default async function StaffPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const myBranchId = session!.user.branchId;

  const [staffList, branches] = await Promise.all([
    prisma.staffUser.findMany({
      where: role === "BRANCH_MANAGER" ? { branchId: myBranchId ?? undefined } : {},
      include: { branch: true, ptAllowedBranches: { select: { branchId: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
  ]);

  const counts = {
    rotating: staffList.filter((s) => s.employeeType === "ROTATING").length,
    fixed: staffList.filter((s) => s.employeeType === "FIXED").length,
    partTime: staffList.filter((s) => s.employeeType === "PART_TIME").length,
  };

  return (
    <div>
      <h1 className="mb-2 text-2xl font-extrabold text-gray-800">จัดการพนักงาน</h1>
      <div className="mb-6 flex flex-wrap gap-2">
        <span className="rounded-full bg-brand-100 px-3 py-1 text-sm font-bold text-brand-700">ทั้งหมด {staffList.length} คน</span>
        <span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-bold text-blue-700">1 หอ/สลับได้ {counts.rotating}</span>
        <span className="rounded-full bg-gray-100 px-3 py-1 text-sm font-bold text-gray-600">2 ตายตัว {counts.fixed}</span>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-700">PT {counts.partTime}</span>
      </div>

      <AddStaffForm
        branches={branches}
        canChooseRole={role === "SUPER_ADMIN"}
        fixedBranchId={role === "BRANCH_MANAGER" ? myBranchId ?? undefined : undefined}
      />

      <div className="mt-6 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">ชื่อ</th>
              <th className="px-4 py-3">อีเมล</th>
              <th className="px-4 py-3">บทบาท</th>
              <th className="px-4 py-3">สาขาประจำ</th>
              <th className="px-4 py-3">ประเภท</th>
              <th className="px-4 py-3">เงินเดือน</th>
              <th className="px-4 py-3">ค่ารถ/เที่ยว</th>
              <th className="px-4 py-3">สถานะ</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {staffList.map((s) => (
              <StaffRow
                key={s.id}
                staff={{
                  ...s,
                  salary: s.salary != null ? Number(s.salary) : null,
                  transportPerTrip: s.transportPerTrip != null ? Number(s.transportPerTrip) : null,
                  ptAllowedBranchIds: s.ptAllowedBranches.map((p) => p.branchId),
                }}
                branches={branches}
                canChooseRole={role === "SUPER_ADMIN"}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
