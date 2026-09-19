import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import AddBranchForm from "@/components/AddBranchForm";
import BranchRow from "@/components/BranchRow";
import SortableHeader from "@/components/SortableHeader";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import { compareValues, type SortDir } from "@/lib/sort";
import { syncBranchesFromPosThrottled } from "@/lib/posBranchSync";
import SyncPosBranchesButton from "@/components/SyncPosBranchesButton";

export default async function BranchesPage({ searchParams }: { searchParams: { sort?: string; dir?: string } }) {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);
  // Pull in anything new from the POS before listing, so the list is never
  // behind the shops that actually exist (throttled — see posBranchSync.ts).
  const sync = await syncBranchesFromPosThrottled();
  const branches = await prisma.branch.findMany({ orderBy: { code: "asc" } });

  const sort = searchParams.sort;
  const dir: SortDir = searchParams.dir === "desc" ? "desc" : "asc";
  function sortHref(key: string, nextDir: SortDir) {
    return `/branches?sort=${key}&dir=${nextDir}`;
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
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">จัดการสาขา ({branches.length} สาขา)</h1>
      <p className="mb-6 text-sm text-gray-500">
        กำหนดจำนวนคนที่ต้องการต่อวัน (จ–อา) ต่อสาขา + สลับพนักงานได้ไหม + ค่ารถ/เที่ยว — กด &quot;แก้ไข&quot; เพื่อแก้ตัวเลขในแถวได้เลย (ระบบจะโชว์เฉพาะช่องที่มีสิทธิ์แก้)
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

      <div className="mt-6 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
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
              <th className="px-3 py-3 text-center">สลับได้</th>
              <SortableHeader label="ค่ารถ/เที่ยว" sortKey="transport" currentSort={sort} currentDir={dir} buildHref={sortHref} align="center" className="px-3 py-3" />
              <th className="px-3 py-3 text-center">ไอดีเช็คอิน / เบอร์ร้าน / เวลา</th>
              <SortableHeader label="สถานะ" sortKey="status" currentSort={sort} currentDir={dir} buildHref={sortHref} className="px-3 py-3" />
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
