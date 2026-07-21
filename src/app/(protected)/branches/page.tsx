import { prisma } from "@/lib/prisma";
import AddBranchForm from "@/components/AddBranchForm";
import BranchRow from "@/components/BranchRow";

export default async function BranchesPage() {
  const branches = await prisma.branch.findMany({ orderBy: { code: "asc" } });

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold text-gray-800">จัดการสาขา ({branches.length} สาขา)</h1>
      <p className="mb-6 text-sm text-gray-500">
        กำหนดจำนวนคนที่ต้องการต่อวัน (จ–อา) ต่อสาขา + สลับพนักงานได้ไหม + ค่ารถ/เที่ยว — กด &quot;แก้ไข&quot; เพื่อแก้ตัวเลขในแถวได้เลย
      </p>

      <AddBranchForm />

      <div className="mt-6 overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-500">
            <tr>
              <th className="px-3 py-2">รหัส</th>
              <th className="px-3 py-2">ชื่อสาขา</th>
              <th className="px-3 py-2 text-center">จ</th>
              <th className="px-3 py-2 text-center">อ</th>
              <th className="px-3 py-2 text-center">พ</th>
              <th className="px-3 py-2 text-center">พฤ</th>
              <th className="px-3 py-2 text-center">ศ</th>
              <th className="px-3 py-2 text-center">ส</th>
              <th className="px-3 py-2 text-center">อา</th>
              <th className="px-3 py-2 text-center">สลับได้</th>
              <th className="px-3 py-2 text-center">ค่ารถ/เที่ยว</th>
              <th className="px-3 py-2">สถานะ</th>
              <th className="px-3 py-2"></th>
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
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
