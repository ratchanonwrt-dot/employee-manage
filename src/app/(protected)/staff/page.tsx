import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import AddStaffForm from "@/components/AddStaffForm";
import StaffRow from "@/components/StaffRow";
import SortableHeader from "@/components/SortableHeader";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import { compareValues, type SortDir } from "@/lib/sort";
import { chipBase, chipOn, chipOff, countBadge } from "@/lib/chipStyles";
import { loadPaymentAgents, agentOptions } from "@/lib/paymentAgents";

const typeFilters = [
  { value: "ROTATING", label: "1 หอ/สลับได้" },
  { value: "FIXED", label: "2 ตายตัว" },
  { value: "PART_TIME", label: "PT" },
] as const;

export default async function StaffPage({ searchParams }: { searchParams: { resigned?: string; type?: string; sort?: string; dir?: string } }) {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const showResigned = searchParams.resigned === "1";
  const activeType = typeFilters.some((t) => t.value === searchParams.type) ? searchParams.type : undefined;
  const sort = searchParams.sort;
  const dir: SortDir = searchParams.dir === "desc" ? "desc" : "asc";
  const permissions = await getPermissionMap(role);

  function filterHref(type?: string) {
    const params = new URLSearchParams();
    if (showResigned) params.set("resigned", "1");
    if (type) params.set("type", type);
    if (sort) params.set("sort", sort);
    if (sort) params.set("dir", dir);
    const qs = params.toString();
    return qs ? `/staff?${qs}` : "/staff";
  }

  function toggleResignedHref() {
    const params = new URLSearchParams();
    if (!showResigned) params.set("resigned", "1");
    if (activeType) params.set("type", activeType);
    if (sort) params.set("sort", sort);
    if (sort) params.set("dir", dir);
    const qs = params.toString();
    return qs ? `/staff?${qs}` : "/staff";
  }

  function sortHref(key: string, nextDir: SortDir) {
    const params = new URLSearchParams();
    if (showResigned) params.set("resigned", "1");
    if (activeType) params.set("type", activeType);
    params.set("sort", key);
    params.set("dir", nextDir);
    return `/staff?${params.toString()}`;
  }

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
  const countByType: Record<(typeof typeFilters)[number]["value"], number> = {
    ROTATING: counts.rotating,
    FIXED: counts.fixed,
    PART_TIME: counts.partTime,
  };
  const filteredStaffList = activeType ? staffList.filter((s) => s.employeeType === activeType) : staffList;
  if (sort) {
    filteredStaffList.sort((a, b) => {
      switch (sort) {
        case "name":
          return compareValues(a.name, b.name, dir);
        case "branch":
          return compareValues(a.branch?.name ?? null, b.branch?.name ?? null, dir);
        case "type":
          return compareValues(a.employeeType, b.employeeType, dir);
        case "salary":
          return compareValues(a.salary != null ? Number(a.salary) : null, b.salary != null ? Number(b.salary) : null, dir);
        case "transport":
          return compareValues(a.transportPerTrip != null ? Number(a.transportPerTrip) : null, b.transportPerTrip != null ? Number(b.transportPerTrip) : null, dir);
        default:
          return 0;
      }
    });
  }

  const paymentAgents = agentOptions(await loadPaymentAgents());

  return (
    <div>
      <h1 className="mb-2 text-2xl font-extrabold text-gray-800">{showResigned ? "พนักงานที่ลาออกแล้ว" : "จัดการพนักงาน"}</h1>
      <div className="mb-6 flex flex-wrap items-center gap-2.5">
        <Link
          href={filterHref(undefined)}
          className={`${chipBase} ${!activeType ? chipOn : chipOff}`}
        >
          ทั้งหมด <span className={countBadge}>{staffList.length}</span>
        </Link>
        {typeFilters.map((t) => (
          <Link
            key={t.value}
            href={filterHref(t.value)}
            className={`${chipBase} ${activeType === t.value ? chipOn : chipOff}`}
          >
            {t.label} <span className={countBadge}>{countByType[t.value]}</span>
          </Link>
        ))}
        <Link href={toggleResignedHref()} className={`${chipBase} ${chipOff} sm:ml-auto`}>
          {showResigned ? `← กลับไปพนักงานปัจจุบัน (${activeCount})` : `พนักงานที่ลาออกแล้ว (${resignedCount})`}
        </Link>
      </div>

      {!showResigned && hasPermission(permissions, "employee.create") && <AddStaffForm branches={branches} rooms={rooms} />}

      <div className="mt-6 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <SortableHeader label="ชื่อ" sortKey="name" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <SortableHeader label="สาขาประจำ" sortKey="branch" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <SortableHeader label="ประเภท" sortKey="type" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <SortableHeader label="เงินเดือน" sortKey="salary" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <SortableHeader label="ค่ารถ/เที่ยว" sortKey="transport" currentSort={sort} currentDir={dir} buildHref={sortHref} />
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {filteredStaffList.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-400">
                  {showResigned ? "ไม่มีพนักงานที่ลาออก" : activeType ? "ไม่พบพนักงานประเภทนี้" : "ยังไม่มีพนักงาน"}
                </td>
              </tr>
            ) : (
              filteredStaffList.map((s) => (
                <StaffRow
                  key={s.id}
                  staff={{
                    ...s,
                    salary: s.salary != null ? Number(s.salary) : null,
                    dailyRateAmount: s.dailyRateAmount != null ? Number(s.dailyRateAmount) : null,
                    socialSecurityAmountPeriod1: s.socialSecurityAmountPeriod1 != null ? Number(s.socialSecurityAmountPeriod1) : null,
                    socialSecurityAmountPeriod2: s.socialSecurityAmountPeriod2 != null ? Number(s.socialSecurityAmountPeriod2) : null,
                    transportPerTrip: s.transportPerTrip != null ? Number(s.transportPerTrip) : null,
                    allowedBranchIds: s.allowedBranches.map((p) => p.branchId),
                  }}
                  branches={branches}
                  rooms={rooms}
                  permissions={permissions}
                  canViewDetail={hasPermission(permissions, "report.staffDetail.view")}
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
