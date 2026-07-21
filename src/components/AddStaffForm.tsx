"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

export default function AddStaffForm({
  branches,
  canChooseRole,
  fixedBranchId,
}: {
  branches: BranchOption[];
  canChooseRole: boolean;
  fixedBranchId?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"SUPER_ADMIN" | "BRANCH_MANAGER">("BRANCH_MANAGER");
  const [branchId, setBranchId] = useState(fixedBranchId ?? branches[0]?.id ?? "");
  const [employeeType, setEmployeeType] = useState<"ROTATING" | "FIXED" | "PART_TIME">("ROTATING");
  const [canWorkAlone, setCanWorkAlone] = useState(false);
  const [hasOwnVehicle, setHasOwnVehicle] = useState(false);
  const [salary, setSalary] = useState("");
  const [transportPerTrip, setTransportPerTrip] = useState("");
  const [minDaysOff, setMinDaysOff] = useState("4");
  const [notes, setNotes] = useState("");
  const [ptAllowed, setPtAllowed] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function togglePtBranch(id: string) {
    setPtAllowed((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await fetch("/api/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        password,
        role,
        branchId: role === "SUPER_ADMIN" ? undefined : branchId,
        employeeType,
        canWorkAlone,
        hasOwnVehicle,
        salary: salary ? Number(salary) : undefined,
        transportPerTrip: transportPerTrip ? Number(transportPerTrip) : undefined,
        minDaysOffPerMonth: minDaysOff ? Number(minDaysOff) : undefined,
        notes: notes || undefined,
        ptAllowedBranchIds: employeeType === "PART_TIME" ? ptAllowed : undefined,
      }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "เพิ่มพนักงานไม่สำเร็จ");
      return;
    }
    setName("");
    setEmail("");
    setPassword("");
    setSalary("");
    setTransportPerTrip("");
    setNotes("");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3 rounded-xl border border-gray-200 bg-white p-4 md:grid-cols-4">
      <input required placeholder="ชื่อ-นามสกุล" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input required type="email" placeholder="อีเมล" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input required type="password" minLength={8} placeholder="รหัสผ่าน (8+ ตัว)" value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      {canChooseRole ? (
        <select value={role} onChange={(e) => setRole(e.target.value as typeof role)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
          <option value="BRANCH_MANAGER">ผู้จัดการสาขา</option>
          <option value="SUPER_ADMIN">HR (ทุกสาขา)</option>
        </select>
      ) : (
        <input disabled value="ผู้จัดการสาขา" className="rounded-lg border border-gray-200 bg-gray-100 px-3 py-2 text-sm text-gray-500" />
      )}
      {role !== "SUPER_ADMIN" && (
        <select value={branchId} onChange={(e) => setBranchId(e.target.value)} disabled={!!fixedBranchId} className="rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100">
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
      <input type="number" min={0} max={31} placeholder="วันหยุดขั้นต่ำ/เดือน" title="วันหยุดขั้นต่ำ/เดือน (กฎหมายแรงงาน)" value={minDaysOff} onChange={(e) => setMinDaysOff(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <label className="flex items-center gap-2 text-sm text-gray-600">
        <input type="checkbox" checked={canWorkAlone} onChange={(e) => setCanWorkAlone(e.target.checked)} />
        ยืนคนเดียวได้
      </label>
      <label className="flex items-center gap-2 text-sm text-gray-600">
        <input type="checkbox" checked={hasOwnVehicle} onChange={(e) => setHasOwnVehicle(e.target.checked)} />
        มีรถส่วนตัว
      </label>
      <input placeholder="หมายเหตุ" value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm md:col-span-3" />
      {employeeType === "PART_TIME" && (
        <div className="col-span-full rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="mb-2 text-xs font-medium text-amber-800">สาขาที่ Part-time คนนี้ไปได้ (เลือกได้หลายสาขา — นอกจากสาขาประจำ)</p>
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
        {loading ? "กำลังเพิ่ม..." : "เพิ่มพนักงาน"}
      </button>
      {error && <p className="col-span-full text-xs text-red-600">{error}</p>}
    </form>
  );
}
