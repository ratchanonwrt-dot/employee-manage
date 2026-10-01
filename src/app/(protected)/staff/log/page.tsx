import Link from "next/link";
import { prisma } from "@/lib/prisma";
import BranchLogFilter from "@/components/BranchLogFilter";
import { formatDateTime } from "@/lib/dateFormat";

interface RawChange {
  from: unknown;
  to: unknown;
}

interface BranchAssignEntry {
  id: string;
  createdAt: Date;
  employeeId: string;
  employeeName: string;
  employeeActive: boolean;
  action: "CREATE" | "UPDATE";
  fromBranchId: string | null;
  toBranchId: string | null;
  changedByName: string;
}

export default async function StaffLogPage({ searchParams }: { searchParams: { branchId?: string } }) {
  const selectedBranchId = searchParams.branchId ?? "";

  const [changeLogs, branches] = await Promise.all([
    prisma.employeeChangeLog.findMany({
      where: { action: { in: ["CREATE", "UPDATE"] } },
      include: {
        employee: { select: { id: true, name: true, isActive: true } },
        changedByUser: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.branch.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
  ]);

  const branchMap = new Map(branches.map((b) => [b.id, b]));
  const branchLabel = (id: string | null) => (id ? branchMap.get(id)?.name ?? "(สาขาที่ถูกลบ)" : null);

  const entries: BranchAssignEntry[] = changeLogs
    .filter((l) => "branchId" in (l.changes as unknown as Record<string, unknown>))
    .map((l) => {
      const c = (l.changes as unknown as Record<string, RawChange>).branchId;
      return {
        id: l.id,
        createdAt: l.createdAt,
        employeeId: l.employee.id,
        employeeName: l.employee.name,
        employeeActive: l.employee.isActive,
        action: l.action as "CREATE" | "UPDATE",
        fromBranchId: (c.from as string | null) ?? null,
        toBranchId: (c.to as string | null) ?? null,
        changedByName: l.changedByUser.name,
      };
    })
    .filter((e) => !selectedBranchId || e.fromBranchId === selectedBranchId || e.toBranchId === selectedBranchId);

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">Log พนักงานเข้า-ย้ายสาขา</h1>
      <p className="mb-4 text-sm text-gray-500">
        ทุกครั้งที่มีการเพิ่มพนักงานใหม่เข้าสาขา หรือย้าย/ถอนออกจากสาขา ระบบจะบันทึกไว้ที่นี่ว่าใครเป็นคนทำรายการ
      </p>

      <div className="mb-4">
        <BranchLogFilter branches={branches} selectedBranchId={selectedBranchId} />
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        {entries.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-gray-400">ยังไม่มีประวัติ</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {entries.map((e) => {
              const fromName = branchLabel(e.fromBranchId);
              const toName = branchLabel(e.toBranchId);
              let badge: { label: string; cls: string };
              let detail: string;
              if (e.action === "CREATE") {
                badge = { label: "➕ เพิ่มพนักงานใหม่", cls: "bg-green-100 text-green-700" };
                detail = toName ? `เข้าสาขา ${toName}` : "ยังไม่ระบุสาขาประจำ";
              } else if (!toName) {
                badge = { label: "🚫 ถอนออกจากสาขา", cls: "bg-gray-200 text-gray-600" };
                detail = fromName ? `ออกจาก ${fromName}` : "";
              } else if (!fromName) {
                badge = { label: "📌 กำหนดสาขาประจำ", cls: "bg-blue-100 text-blue-700" };
                detail = `เข้าสาขา ${toName}`;
              } else {
                badge = { label: "🔁 ย้ายสาขา", cls: "bg-orange-100 text-orange-700" };
                detail = `${fromName} → ${toName}`;
              }
              return (
                <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                  <span className="w-40 shrink-0 text-xs font-medium text-gray-400">{formatDateTime(e.createdAt)}</span>
                  <Link href={`/staff/${e.employeeId}`} className="font-bold text-brand-700 hover:underline">
                    {e.employeeName}
                  </Link>
                  {!e.employeeActive && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-600">ลาออกแล้ว</span>}
                  <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${badge.cls}`}>{badge.label}</span>
                  <span className="font-medium text-gray-700">{detail}</span>
                  <span className="ml-auto text-xs font-bold text-gray-500">โดย {e.changedByName}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
