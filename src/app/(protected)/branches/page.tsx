import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import AddBranchForm from "@/components/AddBranchForm";
import Link from "next/link";
import BranchRow, { type BranchStaffSummary } from "@/components/BranchRow";
import { BRANCH_TABLE_COLUMNS } from "@/lib/branchTable";
import SortableHeader from "@/components/SortableHeader";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import { compareValues, type SortDir } from "@/lib/sort";
import { syncBranchesFromPosThrottled } from "@/lib/posBranchSync";
import SyncPosBranchesButton from "@/components/SyncPosBranchesButton";
import { applyScheduledBranchClosures } from "@/lib/branchClosure";
import { currentWorkDate } from "@/lib/attendance";
import { chipBase, chipOn, chipOff, countBadge } from "@/lib/chipStyles";

// Default view hides closed shops — they're history, not something to schedule.
// "open" includes upcoming branches (they're being prepared); "upcoming" isolates them.
const VIEWS = [
  { value: "open", label: "เปิดอยู่" },
  { value: "upcoming", label: "🚧 กำลังจะเปิด" },
  { value: "rotate", label: "🚆 เดินทางด้วยรถไฟได้" },
  { value: "norotate", label: "เดินทางด้วยรถไฟไม่ได้" },
  { value: "closed", label: "ปิดแล้ว" },
  { value: "all", label: "ทั้งหมด" },
] as const;
type View = (typeof VIEWS)[number]["value"];

export default async function BranchesPage({ searchParams }: { searchParams: { sort?: string; dir?: string; view?: string } }) {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);
  // Pull in anything new from the POS before listing, so the list is never
  // behind the shops that actually exist (throttled — see posBranchSync.ts).
  // Closures first, so a branch closing today never shows as open and the
  // sync below sees its final state.
  await applyScheduledBranchClosures();
  const sync = await syncBranchesFromPosThrottled();
  const [allBranches, employees, weeklyShifts] = await Promise.all([
    prisma.branch.findMany({ orderBy: { code: "asc" } }),
    prisma.employee.findMany({
      where: { isActive: true },
      select: { name: true, employeeType: true, branchId: true, allowedBranches: { select: { branchId: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.weeklyShiftAssignment.groupBy({
      by: ["branchId"],
      where: { status: "WORKING", branchId: { not: null }, employee: { isActive: true } },
      _count: { _all: true },
    }),
  ]);

  const weeklyByBranch = new Map(weeklyShifts.map((w) => [w.branchId, w._count._all]));
  function summaryFor(branchId: string): BranchStaffSummary {
    const named = employees.filter((e) => e.branchId !== branchId && e.allowedBranches.some((a) => a.branchId === branchId));
    return {
      homeStaffNames: employees.filter((e) => e.branchId === branchId).map((e) => e.name.trim()),
      namedCount: named.length,
      namedRotatingCount: named.filter((e) => e.employeeType === "ROTATING").length,
      weeklyShiftCount: weeklyByBranch.get(branchId) ?? 0,
    };
  }

  const view: View = VIEWS.some((v) => v.value === searchParams.view) ? (searchParams.view as View) : "open";
  const today = currentWorkDate();
  const isUpcoming = (b: (typeof allBranches)[number]) => b.isActive && b.opensFrom != null && b.opensFrom > today;
  const inView: Record<View, (b: (typeof allBranches)[number]) => boolean> = {
    open: (b) => b.isActive,
    upcoming: isUpcoming,
    rotate: (b) => b.isActive && b.canRotate,
    norotate: (b) => b.isActive && !b.canRotate,
    closed: (b) => !b.isActive,
    all: () => true,
  };
  const branches = allBranches.filter(inView[view]);
  const openCount = allBranches.filter((b) => b.isActive && !isUpcoming(b)).length;
  const upcomingCount = allBranches.filter(isUpcoming).length;
  const closedCount = allBranches.filter(inView.closed).length;

  const sort = searchParams.sort;
  const dir: SortDir = searchParams.dir === "desc" ? "desc" : "asc";
  function sortHref(key: string, nextDir: SortDir) {
    return `/branches?view=${view}&sort=${key}&dir=${nextDir}`;
  }
  function viewHref(next: View) {
    const params = new URLSearchParams();
    if (next !== "open") params.set("view", next);
    if (sort) params.set("sort", sort);
    if (sort) params.set("dir", dir);
    const qs = params.toString();
    return qs ? `/branches?${qs}` : "/branches";
  }
  if (sort) {
    branches.sort((a, b) => {
      switch (sort) {
        case "code":
          return compareValues(a.code, b.code, dir);
        case "name":
          return compareValues(a.name, b.name, dir);
        case "transport":
          return compareValues(a.transportPerTrip != null ? Number(a.transportPerTrip) : null, b.transportPerTrip != null ? Number(b.transportPerTrip) : null, dir);
        case "status":
          return compareValues(a.isActive, b.isActive, dir);
        default:
          return 0;
      }
    });
  }

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">
        จัดการสาขา ({openCount} สาขาที่เปิด{upcomingCount > 0 ? ` · กำลังจะเปิด ${upcomingCount}` : ""}{closedCount > 0 ? ` · ปิดแล้ว ${closedCount}` : ""})
      </h1>
      <p className="mb-6 text-sm text-gray-500">
        กำหนดจำนวนคนที่ต้องการต่อวัน (จ–อา) ต่อสาขา + ค่ารถ/เที่ยว — กด &quot;แก้ไข&quot; เพื่อแก้ตัวเลขในแถวได้เลย (ระบบจะโชว์เฉพาะช่องที่มีสิทธิ์แก้)
        <br />
        ช่องขวาสุดใช้กับระบบเช็คอินหน้าสาขา: พนักงานจับคู่เครื่องด้วย&quot;ไอดีล็อกอิน IMS ของสาขา&quot; (หรือรหัสสาขาสั้นๆ ก็ได้)
        รหัส OTP จะส่งไปที่เบอร์ที่พนักงานกรอกเอง แล้ว HR ต้องกดอนุมัติเครื่องอีกครั้ง ส่วนเวลาเปิดร้านคือเกณฑ์ตัดสินว่ามาสาย
      </p>

      {hasPermission(permissions, "branch.create") && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
          <div className="text-sm text-gray-600">
            สาขาใหม่ใน POS/IMS จะถูกเพิ่มที่นี่ให้อัตโนมัติ (เช็คทุกครั้งที่เปิดหน้านี้ และทุกคืน)
            {sync && !sync.ok && <span className="ml-2 font-bold text-red-600">— ซิงก์ล่าสุดล้มเหลว: {sync.error}</span>}
            {sync?.ok && sync.posInactive.length > 0 && (
              <span className="ml-2 font-bold text-amber-700">— POS ปิดสาขาเหล่านี้แล้วแต่ที่นี่ยังเปิดอยู่: {sync.posInactive.join(", ")}</span>
            )}
          </div>
          <SyncPosBranchesButton />
        </div>
      )}
      {hasPermission(permissions, "branch.create") && <AddBranchForm />}

      <div className="mt-6 flex flex-wrap items-center gap-2.5">
        {VIEWS.map((v) => (
          <Link key={v.value} href={viewHref(v.value)} className={`${chipBase} ${view === v.value ? chipOn : chipOff}`}>
            {v.label} <span className={countBadge}>{allBranches.filter(inView[v.value]).length}</span>
          </Link>
        ))}
      </div>
      <p className="mt-2 text-xs text-gray-500">
        🚆 เดินทางด้วยรถไฟได้ = พนักงานหอ (ประเภท 1) ทุกคนลงเวรที่สาขานี้ได้ — กดปุ่มในช่องเพื่อเปลี่ยนได้ทันที ·
        กด 👥 เพื่อดูพนักงานประจำ และใส่ชื่อพนักงานที่ให้มาสาขานี้ได้ (สาขาที่รถไฟไปไม่ได้ ก็ระบุชื่อบางคนให้ไปได้)
      </p>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <SortableHeader label="รหัส" sortKey="code" currentSort={sort} currentDir={dir} buildHref={sortHref} className="px-3 py-3" />
              <SortableHeader label="ชื่อสาขา" sortKey="name" currentSort={sort} currentDir={dir} buildHref={sortHref} className="px-3 py-3" />
              <th className="px-3 py-3 text-center">จ</th>
              <th className="px-3 py-3 text-center">อ</th>
              <th className="px-3 py-3 text-center">พ</th>
              <th className="px-3 py-3 text-center">พฤ</th>
              <th className="px-3 py-3 text-center">ศ</th>
              <th className="bg-amber-50 px-3 py-3 text-center text-amber-700">ส</th>
              <th className="bg-amber-50 px-3 py-3 text-center text-amber-700">อา</th>
              <th className="whitespace-nowrap px-3 py-3 text-center">เดินทางด้วยรถไฟได้</th>
              <th className="px-3 py-3 text-center">พนักงาน</th>
              <SortableHeader label="ค่ารถ/เที่ยว" sortKey="transport" currentSort={sort} currentDir={dir} buildHref={sortHref} align="center" className="px-3 py-3" />
              <th className="px-3 py-3 text-center">ไอดีเช็คอิน / เบอร์ร้าน / เวลา</th>
              <SortableHeader label="สถานะ" sortKey="status" currentSort={sort} currentDir={dir} buildHref={sortHref} className="px-3 py-3" />
              <th className="px-3 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {branches.length === 0 && (
              <tr>
                <td colSpan={BRANCH_TABLE_COLUMNS} className="px-4 py-8 text-center text-gray-400">
                  ไม่มีสาขาในหมวดนี้
                </td>
              </tr>
            )}
            {branches.map((b) => (
              <BranchRow
                key={b.id}
                branch={{
                  ...b,
                  closedFrom: b.closedFrom ? b.closedFrom.toISOString().slice(0, 10) : null,
                  opensFrom: b.opensFrom ? b.opensFrom.toISOString().slice(0, 10) : null,
                  transportPerTrip: b.transportPerTrip != null ? Number(b.transportPerTrip) : null,
                }}
                permissions={permissions}
                summary={summaryFor(b.id)}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
