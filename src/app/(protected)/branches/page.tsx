import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import AddBranchForm from "@/components/AddBranchForm";
import BranchRow from "@/components/BranchRow";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";

export default async function BranchesPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role, session!.user.isSuperAdmin ?? false);
  const branches = await prisma.branch.findMany({ orderBy: { code: "asc" } });

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">จัดการสาขา ({branches.length} สาขา)</h1>
      <p className="mb-6 text-sm text-gray-500">
        กำหนดจำนวนคนที่ต้องการต่อวัน (จ–อา) ต่อสาขา + สลับพนักงานได้ไหม + ค่ารถ/เที่ยว — กด &quot;แก้ไข&quot; เพื่อแก้ตัวเลขในแถวได้เลย (ระบบจะโชว์เฉพาะช่องที่มีสิทธิ์แก้)
      </p>

      {hasPermission(permissions, "branch.create") && <AddBranchForm />}

      <div className="mt-6 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-3 py-3">รหัส</th>
              <th className="px-3 py-3">ชื่อสาขา</th>
              <th className="px-3 py-3 text-center">จ</th>
              <th className="px-3 py-3 text-center">อ</th>
              <th className="px-3 py-3 text-center">พ</th>
              <th className="px-3 py-3 text-center">พฤ</th>
              <th className="px-3 py-3 text-center">ศ</th>
              <th className="bg-amber-50 px-3 py-3 text-center text-amber-700">ส</th>
              <th className="bg-amber-50 px-3 py-3 text-center text-amber-700">อา</th>
              <th className="px-3 py-3 text-center">สลับได้</th>
              <th className="px-3 py-3 text-center">ค่ารถ/เที่ยว</th>
              <th className="px-3 py-3">สถานะ</th>
              <th className="px-3 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {branches.map((b) => (
              <BranchRow
                key={b.id}
                branch={{
                  ...b,
                  transportPerTrip: b.transportPerTrip != null ? Number(b.transportPerTrip) : null,
                }}
                permissions={permissions}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
