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
  employmentType: "FULL_TIME" | "PART_TIME";
  transportAllowance: number | null;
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
  const [employmentType, setEmploymentType] = useState(staff.employmentType);
  const [transportAllowance, setTransportAllowance] = useState(staff.transportAllowance != null ? String(staff.transportAllowance) : "");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
        employmentType,
        transportAllowance: transportAllowance ? Number(transportAllowance) : null,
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
        <td className="px-4 py-2">{staff.name}</td>
        <td className="px-4 py-2 text-gray-500">{staff.email}</td>
        <td className="px-4 py-2">{roleLabel[staff.role]}</td>
        <td className="px-4 py-2 text-gray-500">{staff.branch ? `${staff.branch.code} — ${staff.branch.name}` : "ทุกสาขา"}</td>
        <td className="px-4 py-2">
          {staff.employmentType === "PART_TIME" ? (
            <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-700">Part-time (เรียกได้)</span>
          ) : (
            <span className="text-xs text-gray-400">ประจำ</span>
          )}
        </td>
        <td className="px-4 py-2 text-gray-500">{staff.transportAllowance != null ? `${Number(staff.transportAllowance).toLocaleString()} บาท` : "-"}</td>
        <td className="px-4 py-2">
          <ToggleActiveButton endpoint={`/api/staff/${staff.id}`} isActive={staff.isActive} />
        </td>
        <td className="px-4 py-2 whitespace-nowrap">
          <button onClick={() => setEditing((v) => !v)} className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
            {editing ? "ยกเลิก" : "แก้ไข"}
          </button>
          <button onClick={toggleHistory} className="ml-2 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
            {showHistory ? "ซ่อนประวัติ" : "ประวัติการโยกย้าย"}
          </button>
        </td>
      </tr>
      {showHistory && (
        <tr className="border-t border-gray-100 bg-gray-50">
          <td colSpan={8} className="px-4 py-3 text-xs text-gray-600">
            {historyLoading ? (
              "กำลังโหลด..."
            ) : !history || history.length === 0 ? (
              "ยังไม่มีประวัติการโยกย้าย"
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
          <td colSpan={8} className="px-4 py-3">
            <form onSubmit={handleSave} className="grid grid-cols-2 gap-3 md:grid-cols-6">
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
              <select value={employmentType} onChange={(e) => setEmploymentType(e.target.value as typeof employmentType)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                <option value="FULL_TIME">พนักงานประจำ</option>
                <option value="PART_TIME">พนักงาน Part-time (เรียกได้)</option>
              </select>
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder="ค่ารถ (บาท)"
                value={transportAllowance}
                onChange={(e) => setTransportAllowance(e.target.value)}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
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
