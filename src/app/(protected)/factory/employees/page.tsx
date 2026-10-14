import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import AddFactoryEmployeeForm from "@/components/AddFactoryEmployeeForm";
import AddFactoryTeamForm from "@/components/AddFactoryTeamForm";
import FactoryEmployeeRow from "@/components/FactoryEmployeeRow";
import SortableHeader from "@/components/SortableHeader";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import { compareValues, type SortDir } from "@/lib/sort";
import { loadPaymentAgents, agentOptions } from "@/lib/paymentAgents";

export default async function FactoryEmployeesPage({ searchParams }: { searchParams: { resigned?: string; sort?: string; dir?: string } }) {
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
    return `/factory/employees?${params.toString()}`;
  }

  const [employees, activeCount, resignedCount, rooms, teams] = await Promise.all([
    prisma.factoryEmployee.findMany({
      where: { isActive: !showResigned },
      include: { room: { select: { roomNumber: true } }, team: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.factoryEmployee.count({ where: { isActive: true } }),
    prisma.factoryEmployee.count({ where: { isActive: false } }),
    prisma.factoryRoom.findMany({ where: { isActive: true }, orderBy: { roomNumber: "asc" } }),
    prisma.factoryTeam.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
  ]);

  if (sort) {
    employees.sort((a, b) => {
      switch (sort) {
        case "name":
          return compareValues(a.name, b.name, dir);
        case "position":
          return compareValues(a.position, b.position, dir);
        case "team":
          return compareValues(a.team?.name ?? null, b.team?.name ?? null, dir);
        case "room":
          return compareValues(a.room?.roomNumber ?? null, b.room?.roomNumber ?? null, dir);
        case "salary":
          return compareValues(a.salary != null ? Number(a.salary) : null, b.salary != null ? Number(b.salary) : null, dir);
        case "otRate":
          return compareValues(a.otHourlyRate != null ? Number(a.otHourlyRate) : null, b.otHourlyRate != null ? Number(b.otHourlyRate) : null, dir);
        default:
          return 0;
      }
    });
  }

  const counts = {
    packing: employees.filter((e) => e.position === "PACKING").length,
    machine: employees.filter((e) => e.position === "MACHINE").length,
    stock: employees.filter((e) => e.position === "STOCK").length,
    recipe: employees.filter((e) => e.position === "RECIPE").length,
    officer: employees.filter((e) => e.position === "OFFICER").length,
  };

  const paymentAgents = agentOptions(await loadPaymentAgents());

  return (
    <div>
      <h1 className="mb-2 text-2xl font-extrabold text-gray-800">{showResigned ? "พนักงานโรงงานที่ลาออกแล้ว" : "พนักงานโรงงาน"}</h1>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-brand-100 px-3 py-1 text-sm font-bold text-brand-700">ทั้งหมด {employees.length} คน</span>
        {!showResigned && (
          <>
            <span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-bold text-blue-700">Packing {counts.packing}</span>
            <span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-bold text-blue-700">Machine {counts.machine}</span>
            <span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-bold text-blue-700">Stock {counts.stock}</span>
            <span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-bold text-blue-700">Recipe {counts.recipe}</span>
            <span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-bold text-blue-700">Officer {counts.officer}</span>
          </>
        )}
        <Link
          href={showResigned ? "/factory/employees" : "/factory/employees?resigned=1"}
          className="ml-auto rounded-full bg-gray-100 px-3 py-1 text-sm font-bold text-gray-600 hover:bg-gray-200"
        >
          {showResigned ? `← กลับไปพนักงานปัจจุบัน (${activeCount})` : `พนักงานที่ลาออกแล้ว (${resignedCount})`}
        </Link>
      </div>

      {!showResigned && hasPermission(permissions, "factory.employee.create") && <AddFactoryEmployeeForm rooms={rooms} teams={teams} />}
      {!showResigned && hasPermission(permissions, "factory.team.create") && <AddFactoryTeamForm teams={teams} />}

      <div className="mt-6 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <SortableHeader label="ชื่อ" sortKey="name" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <SortableHeader label="ตำแหน่ง" sortKey="position" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <SortableHeader label="ทีม" sortKey="team" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <SortableHeader label="ห้องพัก" sortKey="room" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <SortableHeader label="เงินเดือน" sortKey="salary" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <SortableHeader label="อัตรา OT" sortKey="otRate" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {employees.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-gray-400">
                  {showResigned ? "ไม่มีพนักงานที่ลาออก" : "ยังไม่มีพนักงานโรงงาน"}
                </td>
              </tr>
            ) : (
              employees.map((e) => (
                <FactoryEmployeeRow
                  key={e.id}
                  employee={{
                    ...e,
                    salary: e.salary != null ? Number(e.salary) : null,
                    socialSecurityAmountPeriod1: e.socialSecurityAmountPeriod1 != null ? Number(e.socialSecurityAmountPeriod1) : null,
                    socialSecurityAmountPeriod2: e.socialSecurityAmountPeriod2 != null ? Number(e.socialSecurityAmountPeriod2) : null,
                    otHourlyRate: e.otHourlyRate != null ? Number(e.otHourlyRate) : null,
                  }}
                  rooms={rooms}
                  teams={teams}
                  permissions={permissions}
                  showResigned={showResigned}
                  paymentAgents={paymentAgents}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
