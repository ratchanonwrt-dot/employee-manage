import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import AddOfficeEmployeeForm from "@/components/AddOfficeEmployeeForm";
import OfficeEmployeeRow from "@/components/OfficeEmployeeRow";
import SortableHeader from "@/components/SortableHeader";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import { compareValues, type SortDir } from "@/lib/sort";

export default async function OfficeEmployeesPage({ searchParams }: { searchParams: { resigned?: string; sort?: string; dir?: string } }) {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const showResigned = searchParams.resigned === "1";
  const sort = searchParams.sort;
  const dir: SortDir = searchParams.dir === "desc" ? "desc" : "asc";
  const permissions = await getPermissionMap(role);

  function sortHref(key: string, nextDir: SortDir) {
    const params = new URLSearchParams();
    if (showResigned) params.set("resigned", "1");
    params.set("sort", key);
    params.set("dir", nextDir);
    return `/office/employees?${params.toString()}`;
  }

  const [employees, activeCount, resignedCount] = await Promise.all([
    prisma.officeEmployee.findMany({
      where: { isActive: !showResigned },
      orderBy: { createdAt: "desc" },
    }),
    prisma.officeEmployee.count({ where: { isActive: true } }),
    prisma.officeEmployee.count({ where: { isActive: false } }),
  ]);

  if (sort) {
    employees.sort((a, b) => {
      switch (sort) {
        case "name":
          return compareValues(a.name, b.name, dir);
        case "position":
          return compareValues(a.position, b.position, dir);
        case "salary":
          return compareValues(a.salary != null ? Number(a.salary) : null, b.salary != null ? Number(b.salary) : null, dir);
        default:
          return 0;
      }
    });
  }

  return (
    <div>
      <h1 className="mb-2 text-2xl font-extrabold text-gray-800">{showResigned ? "พนักงานออฟฟิสที่ลาออกแล้ว" : "พนักงานออฟฟิส"}</h1>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-brand-100 px-3 py-1 text-sm font-bold text-brand-700">ทั้งหมด {employees.length} คน</span>
        <Link
          href={showResigned ? "/office/employees" : "/office/employees?resigned=1"}
          className="ml-auto rounded-full bg-gray-100 px-3 py-1 text-sm font-bold text-gray-600 hover:bg-gray-200"
        >
          {showResigned ? `← กลับไปพนักงานปัจจุบัน (${activeCount})` : `พนักงานที่ลาออกแล้ว (${resignedCount})`}
        </Link>
      </div>

      {!showResigned && hasPermission(permissions, "office.employee.create") && <AddOfficeEmployeeForm />}

      <div className="mt-6 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <SortableHeader label="ชื่อ" sortKey="name" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <SortableHeader label="ตำแหน่ง" sortKey="position" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <SortableHeader label="เงินเดือน" sortKey="salary" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {employees.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-gray-400">
                  {showResigned ? "ไม่มีพนักงานที่ลาออก" : "ยังไม่มีพนักงานออฟฟิส"}
                </td>
              </tr>
            ) : (
              employees.map((e) => (
                <OfficeEmployeeRow
                  key={e.id}
                  employee={{
                    ...e,
                    salary: e.salary != null ? Number(e.salary) : null,
                    socialSecurityAmount: e.socialSecurityAmount != null ? Number(e.socialSecurityAmount) : null,
                    otherIncomeAmount: e.otherIncomeAmount != null ? Number(e.otherIncomeAmount) : null,
                  }}
                  permissions={permissions}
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
