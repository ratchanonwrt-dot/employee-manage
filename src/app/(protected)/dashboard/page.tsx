import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const branchId = session!.user.branchId;

  const staffFilter = role === "SUPER_ADMIN" ? { isActive: true } : { branchId: branchId ?? undefined, isActive: true };

  const [totalStaff, rotatingStaff, partTimeStaff, totalBranches, byBranch] = await Promise.all([
    prisma.employee.count({ where: staffFilter }),
    prisma.employee.count({ where: { ...staffFilter, employeeType: "ROTATING" } }),
    prisma.employee.count({ where: { ...staffFilter, employeeType: "PART_TIME" } }),
    prisma.branch.count({ where: { isActive: true } }),
    prisma.branch.findMany({
      where: role === "SUPER_ADMIN" ? { isActive: true } : { id: branchId ?? undefined },
      select: { id: true, name: true, code: true, _count: { select: { employees: { where: { isActive: true } } } } },
      orderBy: { code: "asc" },
    }),
  ]);

  const stats = [
    { label: "พนักงานทั้งหมด", value: totalStaff, cls: "border-brand-200 bg-brand-50 text-brand-700" },
    { label: "หอ (สลับสาขาได้)", value: rotatingStaff, cls: "border-blue-200 bg-blue-50 text-blue-700" },
    { label: "Part-time", value: partTimeStaff, cls: "border-amber-200 bg-amber-50 text-amber-700" },
    { label: "สาขาที่เปิดใช้งาน", value: totalBranches, cls: "border-green-200 bg-green-50 text-green-700" },
  ];

  return (
    <div>
      <h1 className="mb-6 text-2xl font-extrabold text-gray-800">ภาพรวมระบบ</h1>

      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className={`rounded-2xl border p-4 shadow-sm ${s.cls}`}>
            <p className="text-sm font-semibold opacity-80">{s.label}</p>
            <p className="mt-1 text-3xl font-extrabold">{s.value.toLocaleString()}</p>
          </div>
        ))}
      </div>

      <h2 className="mb-3 text-lg font-bold text-gray-800">พนักงานประจำตามสาขา (สาขาประจำ)</h2>
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">รหัสสาขา</th>
              <th className="px-4 py-3">ชื่อสาขา</th>
              <th className="px-4 py-3">จำนวนพนักงาน</th>
            </tr>
          </thead>
          <tbody>
            {byBranch.map((b) => (
              <tr key={b.id} className="border-t border-gray-100 hover:bg-gray-50">
                <td className="px-4 py-2 font-mono font-bold text-brand-700">{b.code}</td>
                <td className="px-4 py-2 font-medium">{b.name}</td>
                <td className="px-4 py-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${b._count.employees > 0 ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-400"}`}>
                    {b._count.employees.toLocaleString()} คน
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
