"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ToggleActiveButton from "@/components/ToggleActiveButton";

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

interface Staff {
  id: string;
  name: string;
  email: string;
  role: "SUPER_ADMIN" | "BRANCH_MANAGER";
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
  ptAllowedBranchIds: string[];
}

interface TransferLogEntry {
  id: string;
  createdAt: string;
  fromBranch: { code: string; name: string } | null;
  toBranch: { code: string; name: string } | null;
  changedByStaff: { name: string };
}

const roleLabel: Record<string, string> = {
  SUPER_ADMIN: "HR (ทุกสาขา)",
  BRANCH_MANAGER: "ผู้จัดการสาขา",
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
  canChooseRole,
}: {
  staff: Staff;
  branches: BranchOption[];
  canChooseRole: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(staff.name);
  const [email, setEmail] = useState(staff.email);
  const [password, setPassword] = useState("");
  const [role, setRole] = useState(staff.role);
  const [branchId, setBranchId] = useState(staff.branchId ?? branches[0]?.id ?? "");
  const [employeeType, setEmployeeType] = useState(staff.employeeType);
  const [canWorkAlone, setCanWorkAlone] = useState(staff.canWorkAlone);
  const [hasOwnVehicle, setHasOwnVehicle] = useState(staff.hasOwnVehicle);
  const [salary, setSalary] = useState(staff.salary != null ? String(staff.salary) : "");
  const [transportPerTrip, setTransportPerTrip] = useState(staff.transportPerTrip != null ? String(staff.transportPerTrip) : "");
  const [minDaysOff, setMinDaysOff] = useState(String(staff.minDaysOffPerMonth));
  const [notes, setNotes] = useState(staff.notes ?? "");
  const [ptAllowed, setPtAllowed] = useState<string[]>(staff.ptAllowedBranchIds);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function togglePtBranch(id: string) {
    setPtAllowed((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<TransferLogEntry[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await fetch(`/api/staff/${staff.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        password: password || undefined,
        role,
        branchId: role === "SUPER_ADMIN" ? undefined : branchId,
        employeeType,
        canWorkAlone,
        hasOwnVehicle,
        salary: salary ? Number(salary) : null,
        transportPerTrip: transportPerTrip ? Number(transportPerTrip) : null,
        minDaysOffPerMonth: minDaysOff ? Number(minDaysOff) : undefined,
        notes: notes || null,
        ptAllowedBranchIds: employeeType === "PART_TIME" ? ptAllowed : [],
      }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setEditing(false);
    setPassword("");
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

  return (
    <>
      <tr className="border-t border-gray-100">
        <td className="px-4 py-2">
          {staff.name}
          {staff.canWorkAlone && <span className="ml-1 text-xs text-green-600" title="ยืนคนเดียวได้">●</span>}
        </td>
        <td className="px-4 py-2 text-gray-500">{staff.email}</td>
        <td className="px-4 py-2">{roleLabel[staff.role]}</td>
        <td className="px-4 py-2 text-gray-500">{staff.branch ? `${staff.branch.code} — ${staff.branch.name}` : "ทุกสาขา"}</td>
        <td className="px-4 py-2">
          <span className={`rounded-full px-2 py-1 text-xs font-medium ${typeBadgeClass[staff.employeeType]}`}>{typeLabel[staff.employeeType]}</span>
        </td>
        <td className="px-4 py-2 text-gray-500">
          {staff.salary != null ? `${Number(staff.salary).toLocaleString()}${staff.employeeType === "PART_TIME" ? "/วัน" : "/ด."}` : "-"}
        </td>
        <td className="px-4 py-2 text-gray-500">{staff.transportPerTrip != null ? `${Number(staff.transportPerTrip).toLocaleString()}` : "-"}</td>
        <td className="px-4 py-2">
          <ToggleActiveButton endpoint={`/api/staff/${staff.id}`} isActive={staff.isActive} />
        </td>
        <td className="whitespace-nowrap px-4 py-2">
          <button onClick={() => setEditing((v) => !v)} className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
            {editing ? "ยกเลิก" : "แก้ไข"}
          </button>
          <button onClick={toggleHistory} className="ml-2 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
            {showHistory ? "ซ่อนประวัติ" : "ประวัติย้ายสาขา"}
          </button>
        </td>
      </tr>
      {showHistory && (
        <tr className="border-t border-gray-100 bg-gray-50">
          <td colSpan={9} className="px-4 py-3 text-xs text-gray-600">
            {historyLoading ? (
              "กำลังโหลด..."
            ) : !history || history.length === 0 ? (
              "ยังไม่มีประวัติการย้ายสาขาประจำ"
            ) : (
              <ul className="space-y-1">
                {history.map((h) => (
                  <li key={h.id}>
                    {new Date(h.createdAt).toLocaleDateString("th-TH")} — {h.fromBranch ? h.fromBranch.name : "ทุกสาขา"} → {h.toBranch ? h.toBranch.name : "ทุกสาขา"} (โดย {h.changedByStaff.name})
                  </li>
                ))}
              </ul>
            )}
          </td>
        </tr>
      )}
      {editing && (
        <tr className="border-t border-gray-100 bg-gray-50">
          <td colSpan={9} className="px-4 py-3">
            <form onSubmit={handleSave} className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <input required placeholder="ชื่อ-นามสกุล" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              <input required type="email" placeholder="อีเมล" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              <input type="password" minLength={8} placeholder="รหัสผ่านใหม่ (เว้นว่าง = ไม่เปลี่ยน)" value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              {canChooseRole ? (
                <select value={role} onChange={(e) => setRole(e.target.value as typeof role)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                  <option value="BRANCH_MANAGER">ผู้จัดการสาขา</option>
                  <option value="SUPER_ADMIN">HR (ทุกสาขา)</option>
                </select>
              ) : (
                <input disabled value={roleLabel[role]} className="rounded-lg border border-gray-200 bg-gray-100 px-3 py-2 text-sm text-gray-500" />
              )}
              {role !== "SUPER_ADMIN" && (
                <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              )}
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
              {employeeType === "PART_TIME" && (
                <div className="col-span-full rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <p className="mb-2 text-xs font-medium text-amber-800">สาขาที่ Part-time คนนี้ไปได้ (เลือกได้หลายสาขา)</p>
                  <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 md:grid-cols-4">
                    {branches.map((b) => (
                      <label key={b.id} className="flex items-center gap-1 text-xs text-gray-700">
                        <input type="checkbox" checked={ptAllowed.includes(b.id)} onChange={() => togglePtBranch(b.id)} />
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
