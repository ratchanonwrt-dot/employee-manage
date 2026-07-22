"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

interface Staff {
  id: string;
  name: string;
  phone: string | null;
  branchId: string | null;
  branch: { code: string; name: string } | null;
  isActive: boolean;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  canWorkAlone: boolean;
  hasOwnVehicle: boolean;
  salary: number | null;
  transportPerTrip: number | null;
  minDaysOffPerMonth: number;
  notes: string | null;
  allowedBranchIds: string[];
}

interface TransferLogEntry {
  id: string;
  createdAt: string;
  fromBranch: { code: string; name: string } | null;
  toBranch: { code: string; name: string } | null;
  changedByUser: { name: string };
}

interface ChangeLogEntry {
  id: string;
  createdAt: string;
  action: "CREATE" | "UPDATE" | "RESIGN" | "RESTORE";
  changes: Record<string, { from: unknown; to: unknown }>;
  changedByUser: { name: string };
}

const changeFieldLabel: Record<string, string> = {
  name: "ชื่อ",
  phone: "เบอร์โทร",
  branchId: "สาขาประจำ",
  employeeType: "ประเภท",
  canWorkAlone: "ยืนคนเดียวได้",
  hasOwnVehicle: "มีรถส่วนตัว",
  salary: "เงินเดือน/ค่าแรง",
  transportPerTrip: "ค่ารถ/เที่ยว",
  minDaysOffPerMonth: "วันหยุดขั้นต่ำ/เดือน",
  notes: "หมายเหตุ",
  isActive: "สถานะการทำงาน",
  allowedBranchIds: "สาขาที่ไปได้เพิ่มเติม",
};

const actionLabel: Record<ChangeLogEntry["action"], string> = {
  CREATE: "สร้างข้อมูล",
  UPDATE: "แก้ไขข้อมูล",
  RESIGN: "ลบออกจากรายชื่อ",
  RESTORE: "กู้คืน",
};

const typeLabel: Record<Staff["employeeType"], string> = {
  ROTATING: "1 — หอ (สลับได้)",
  FIXED: "2 — ตายตัว",
  PART_TIME: "PT",
};

const typeBadgeClass: Record<Staff["employeeType"], string> = {
  ROTATING: "bg-blue-100 text-blue-700",
  FIXED: "bg-gray-100 text-gray-600",
  PART_TIME: "bg-amber-100 text-amber-700",
};

export default function StaffRow({
  staff,
  branches,
  canViewDetail,
  showResigned,
}: {
  staff: Staff;
  branches: BranchOption[];
  canViewDetail: boolean;
  showResigned: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [name, setName] = useState(staff.name);
  const [phone, setPhone] = useState(staff.phone ?? "");
  const [branchId, setBranchId] = useState(staff.branchId ?? "");
  const [employeeType, setEmployeeType] = useState(staff.employeeType);
  const [canWorkAlone, setCanWorkAlone] = useState(staff.canWorkAlone);
  const [hasOwnVehicle, setHasOwnVehicle] = useState(staff.hasOwnVehicle);
  const [salary, setSalary] = useState(staff.salary != null ? String(staff.salary) : "");
  const [transportPerTrip, setTransportPerTrip] = useState(staff.transportPerTrip != null ? String(staff.transportPerTrip) : "");
  const [minDaysOff, setMinDaysOff] = useState(String(staff.minDaysOffPerMonth));
  const [notes, setNotes] = useState(staff.notes ?? "");
  const [allowedBranches, setAllowedBranches] = useState<string[]>(staff.allowedBranchIds);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function toggleAllowedBranch(id: string) {
    setAllowedBranches((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<TransferLogEntry[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [showEditHistory, setShowEditHistory] = useState(false);
  const [editHistory, setEditHistory] = useState<ChangeLogEntry[] | null>(null);
  const [editHistoryLoading, setEditHistoryLoading] = useState(false);

  function formatChangeValue(field: string, value: unknown): string {
    if (value === null || value === undefined) return "-";
    if (field === "branchId") return branches.find((b) => b.id === value)?.name ?? String(value);
    if (field === "employeeType") return typeLabel[value as Staff["employeeType"]] ?? String(value);
    if (field === "allowedBranchIds" && Array.isArray(value)) {
      return value.length ? value.map((id) => branches.find((b) => b.id === id)?.name ?? id).join(", ") : "(ไม่มี)";
    }
    if (typeof value === "boolean") return value ? "ใช่" : "ไม่ใช่";
    return String(value);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await fetch(`/api/staff/${staff.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        phone: phone || null,
        branchId: branchId || null,
        employeeType,
        canWorkAlone,
        hasOwnVehicle,
        salary: salary ? Number(salary) : null,
        transportPerTrip: transportPerTrip ? Number(transportPerTrip) : null,
        minDaysOffPerMonth: minDaysOff ? Number(minDaysOff) : undefined,
        notes: notes || null,
        allowedBranchIds: employeeType !== "ROTATING" ? allowedBranches : [],
      }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setEditing(false);
    router.refresh();
  }

  async function toggleHistory() {
    const next = !showHistory;
    setShowHistory(next);
    if (next && history === null) {
      setHistoryLoading(true);
      const res = await fetch(`/api/staff/${staff.id}/transfers`);
      const data = await res.json();
      setHistory(res.ok ? data.transfers : []);
      setHistoryLoading(false);
    }
  }

  async function toggleEditHistory() {
    const next = !showEditHistory;
    setShowEditHistory(next);
    if (next && editHistory === null) {
      setEditHistoryLoading(true);
      const res = await fetch(`/api/staff/${staff.id}/history`);
      const data = await res.json();
      setEditHistory(res.ok ? data.history : []);
      setEditHistoryLoading(false);
    }
  }

  async function handleResign() {
    if (!confirm(`ยืนยันลบ "${staff.name}" ออกจากรายชื่อพนักงาน? (ข้อมูลเดิมยังอยู่ ดูย้อนหลังได้ที่ "พนักงานที่ลาออกแล้ว")`)) return;
    setStatusLoading(true);
    await fetch(`/api/staff/${staff.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: false }),
    });
    setStatusLoading(false);
    router.refresh();
  }

  async function handleRestore() {
    setStatusLoading(true);
    await fetch(`/api/staff/${staff.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: true }),
    });
    setStatusLoading(false);
    router.refresh();
  }

  return (
    <>
      <tr className="border-t border-gray-100">
        <td className="px-4 py-2">
          {canViewDetail ? (
            <Link href={`/staff/${staff.id}`} className="font-bold text-brand-700 hover:underline">
              {staff.name}
            </Link>
          ) : (
            staff.name
          )}
          {staff.canWorkAlone && <span className="ml-1 text-xs text-green-600" title="ยืนคนเดียวได้">●</span>}
        </td>
        <td className="px-4 py-2 text-gray-500">{staff.branch ? `${staff.branch.code} — ${staff.branch.name}` : "ยังไม่ระบุ"}</td>
        <td className="px-4 py-2">
          <span className={`rounded-full px-2 py-1 text-xs font-medium ${typeBadgeClass[staff.employeeType]}`}>{typeLabel[staff.employeeType]}</span>
        </td>
        <td className="px-4 py-2 text-gray-500">
          {staff.salary != null ? `${Number(staff.salary).toLocaleString()}${staff.employeeType === "PART_TIME" ? "/วัน" : "/ด."}` : "-"}
        </td>
        <td className="px-4 py-2 text-gray-500">{staff.transportPerTrip != null ? `${Number(staff.transportPerTrip).toLocaleString()}` : "-"}</td>
        <td className="whitespace-nowrap px-4 py-2">
          {showResigned ? (
            <button onClick={handleRestore} disabled={statusLoading} className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700 disabled:opacity-50">
              {statusLoading ? "..." : "กู้คืน"}
            </button>
          ) : (
            <>
              <button onClick={() => setEditing((v) => !v)} className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
                {editing ? "ยกเลิก" : "แก้ไข"}
              </button>
              <button onClick={toggleHistory} className="ml-2 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
                {showHistory ? "ซ่อนประวัติ" : "ประวัติย้ายสาขา"}
              </button>
              <button onClick={toggleEditHistory} className="ml-2 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
                {showEditHistory ? "ซ่อนประวัติแก้ไข" : "ประวัติแก้ไข"}
              </button>
              <button onClick={handleResign} disabled={statusLoading} className="ml-2 rounded-full bg-red-100 px-3 py-1 text-xs font-medium text-red-600 disabled:opacity-50">
                {statusLoading ? "..." : "ลบ"}
              </button>
            </>
          )}
        </td>
      </tr>
      {showHistory && (
        <tr className="border-t border-gray-100 bg-gray-50">
          <td colSpan={6} className="px-4 py-3 text-xs text-gray-600">
            {historyLoading ? (
              "กำลังโหลด..."
            ) : !history || history.length === 0 ? (
              "ยังไม่มีประวัติการย้ายสาขาประจำ"
            ) : (
              <ul className="space-y-1">
                {history.map((h) => (
                  <li key={h.id}>
                    {new Date(h.createdAt).toLocaleDateString("th-TH")} — {h.fromBranch ? h.fromBranch.name : "ยังไม่ระบุ"} → {h.toBranch ? h.toBranch.name : "ยังไม่ระบุ"} (โดย {h.changedByUser.name})
                  </li>
                ))}
              </ul>
            )}
          </td>
        </tr>
      )}
      {showEditHistory && (
        <tr className="border-t border-gray-100 bg-gray-50">
          <td colSpan={6} className="px-4 py-3 text-xs text-gray-600">
            {editHistoryLoading ? (
              "กำลังโหลด..."
            ) : !editHistory || editHistory.length === 0 ? (
              "ยังไม่มีประวัติการแก้ไข"
            ) : (
              <ul className="space-y-2">
                {editHistory.map((h) => (
                  <li key={h.id}>
                    <span className="font-bold text-gray-700">
                      {new Date(h.createdAt).toLocaleString("th-TH")} — {actionLabel[h.action]} (โดย {h.changedByUser.name})
                    </span>
                    {Object.keys(h.changes).length > 0 && (
                      <ul className="ml-4 mt-1 list-disc space-y-0.5">
                        {Object.entries(h.changes).map(([field, { from, to }]) => (
                          <li key={field}>
                            {changeFieldLabel[field] ?? field}: {formatChangeValue(field, from)} → {formatChangeValue(field, to)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </td>
        </tr>
      )}
      {editing && (
        <tr className="border-t border-gray-100 bg-gray-50">
          <td colSpan={6} className="px-4 py-3">
            <form onSubmit={handleSave} className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <input required placeholder="ชื่อ-นามสกุล" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              <input placeholder="เบอร์โทร" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                <option value="">ยังไม่ระบุสาขา</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
              <select value={employeeType} onChange={(e) => setEmployeeType(e.target.value as typeof employeeType)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                <option value="ROTATING">1 — หอ (สลับสาขาได้)</option>
                <option value="FIXED">2 — อยู่นอก (ตายตัว)</option>
                <option value="PART_TIME">PT — พาร์ทไทม์</option>
              </select>
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder={employeeType === "PART_TIME" ? "ค่าแรง/วัน (บาท)" : "เงินเดือน/เดือน (บาท)"}
                value={salary}
                onChange={(e) => setSalary(e.target.value)}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
              <input type="number" min={0} step="0.01" placeholder="ค่ารถ/เที่ยว (บาท)" value={transportPerTrip} onChange={(e) => setTransportPerTrip(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              <input type="number" min={0} max={31} placeholder="วันหยุดขั้นต่ำ/เดือน" title="วันหยุดขั้นต่ำ/เดือน" value={minDaysOff} onChange={(e) => setMinDaysOff(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              <label className="flex items-center gap-2 text-sm text-gray-600">
                <input type="checkbox" checked={canWorkAlone} onChange={(e) => setCanWorkAlone(e.target.checked)} />
                ยืนคนเดียวได้
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-600">
                <input type="checkbox" checked={hasOwnVehicle} onChange={(e) => setHasOwnVehicle(e.target.checked)} />
                มีรถส่วนตัว
              </label>
              <input placeholder="หมายเหตุ" value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              {employeeType !== "ROTATING" && (
                <div className="col-span-full rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <p className="mb-2 text-xs font-medium text-amber-800">สาขาที่คนนี้ไปได้ นอกจากสาขาประจำ</p>
                  <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 md:grid-cols-4">
                    {branches.map((b) => (
                      <label key={b.id} className="flex items-center gap-1 text-xs text-gray-700">
                        <input type="checkbox" checked={allowedBranches.includes(b.id)} onChange={() => toggleAllowedBranch(b.id)} />
                        {b.name}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <button type="submit" disabled={loading} className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
                {loading ? "กำลังบันทึก..." : "บันทึก"}
              </button>
              {error && <p className="col-span-full text-xs text-red-600">{error}</p>}
            </form>
          </td>
        </tr>
      )}
    </>
  );
}
