"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

interface RoomOption {
  id: string;
  roomNumber: string;
  building: "TAOPOON" | "NEW_BUILDING";
}

export default function AddStaffForm({ branches, rooms }: { branches: BranchOption[]; rooms: RoomOption[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [address, setAddress] = useState("");
  const [branchId, setBranchId] = useState(branches[0]?.id ?? "");
  const [employeeType, setEmployeeType] = useState<"ROTATING" | "FIXED" | "PART_TIME">("ROTATING");
  const [canWorkAlone, setCanWorkAlone] = useState(false);
  const [hasOwnVehicle, setHasOwnVehicle] = useState(false);
  const [salary, setSalary] = useState("");
  const [isDailyRate, setIsDailyRate] = useState(false);
  const [dailyRateAmount, setDailyRateAmount] = useState("");
  const [socialSecurityEnabled, setSocialSecurityEnabled] = useState(false);
  const [socialSecurityAmountPeriod1, setSocialSecurityAmountPeriod1] = useState("");
  const [socialSecurityAmountPeriod2, setSocialSecurityAmountPeriod2] = useState("");
  const [withholdingTaxEnabled, setWithholdingTaxEnabled] = useState(false);
  const [transportPerTrip, setTransportPerTrip] = useState("");
  const [minDaysOff, setMinDaysOff] = useState("4");
  const [notes, setNotes] = useState("");
  const [allowedBranches, setAllowedBranches] = useState<string[]>([]);
  const [roomId, setRoomId] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankAccountName, setBankAccountName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function toggleAllowedBranch(id: string) {
    setAllowedBranches((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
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
        phone: phone || undefined,
        nationalId: nationalId || undefined,
        address: address || undefined,
        branchId: branchId || undefined,
        employeeType,
        canWorkAlone,
        hasOwnVehicle,
        salary: salary ? Number(salary) : undefined,
        isDailyRate: employeeType !== "PART_TIME" ? isDailyRate : undefined,
        dailyRateAmount: employeeType !== "PART_TIME" && isDailyRate && dailyRateAmount ? Number(dailyRateAmount) : undefined,
        socialSecurityEnabled,
        socialSecurityAmountPeriod1: socialSecurityEnabled && socialSecurityAmountPeriod1 ? Number(socialSecurityAmountPeriod1) : undefined,
        socialSecurityAmountPeriod2: socialSecurityEnabled && socialSecurityAmountPeriod2 ? Number(socialSecurityAmountPeriod2) : undefined,
        withholdingTaxEnabled,
        transportPerTrip: transportPerTrip ? Number(transportPerTrip) : undefined,
        minDaysOffPerMonth: minDaysOff ? Number(minDaysOff) : undefined,
        notes: notes || undefined,
        allowedBranchIds: employeeType !== "ROTATING" ? allowedBranches : undefined,
        roomId: employeeType === "ROTATING" && roomId ? roomId : undefined,
        bankName: bankName || undefined,
        bankAccountNumber: bankAccountNumber || undefined,
        bankAccountName: bankAccountName || undefined,
      }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "เพิ่มพนักงานไม่สำเร็จ");
      return;
    }
    setName("");
    setPhone("");
    setNationalId("");
    setAddress("");
    setSalary("");
    setIsDailyRate(false);
    setDailyRateAmount("");
    setSocialSecurityEnabled(false);
    setSocialSecurityAmountPeriod1("");
    setSocialSecurityAmountPeriod2("");
    setWithholdingTaxEnabled(false);
    setTransportPerTrip("");
    setNotes("");
    setAllowedBranches([]);
    setRoomId("");
    setBankName("");
    setBankAccountNumber("");
    setBankAccountName("");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3 rounded-xl border border-gray-200 bg-white p-4 md:grid-cols-4">
      <input required placeholder="ชื่อ-นามสกุล" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input placeholder="เบอร์โทร" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input placeholder="เลขบัตรประชาชน" value={nationalId} onChange={(e) => setNationalId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input placeholder="ที่อยู่" value={address} onChange={(e) => setAddress(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm md:col-span-2" />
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
      {employeeType !== "PART_TIME" && (
        <>
          <label className="flex items-center gap-2 text-sm text-gray-600">
            <input type="checkbox" checked={isDailyRate} onChange={(e) => setIsDailyRate(e.target.checked)} />
            รับเงินเป็นวัน (Daily Rate)
          </label>
          {isDailyRate && (
            <input
              type="number"
              min={0}
              step="0.01"
              placeholder="ค่าแรง/วัน (บาท)"
              value={dailyRateAmount}
              onChange={(e) => setDailyRateAmount(e.target.value)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          )}
        </>
      )}
      <div>
        <label className="mb-1 block text-xs font-bold text-gray-500" title="วันหยุดขั้นต่ำ/เดือน (กฎหมายแรงงาน)">
          วันหยุดขั้นต่ำ/เดือน
        </label>
        <input type="number" min={0} max={31} value={minDaysOff} onChange={(e) => setMinDaysOff(e.target.value)} className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      </div>
      <label className="flex items-center gap-2 text-sm text-gray-600">
        <input type="checkbox" checked={canWorkAlone} onChange={(e) => setCanWorkAlone(e.target.checked)} />
        ยืนคนเดียวได้
      </label>
      <label className="flex items-center gap-2 text-sm text-gray-600">
        <input type="checkbox" checked={hasOwnVehicle} onChange={(e) => setHasOwnVehicle(e.target.checked)} />
        มีรถส่วนตัว
      </label>
      <label className="flex items-center gap-2 text-sm text-gray-600">
        <input type="checkbox" checked={socialSecurityEnabled} onChange={(e) => setSocialSecurityEnabled(e.target.checked)} />
        <span>
          หักประกันสังคม (ผู้ประกันตน)
          <span className="block text-[11px] font-normal text-emerald-700">ตั้งแต่ ต.ค. 69: ระบบคิดให้อัตโนมัติ 5% ของค่าจ้างที่ได้รับจริง (เงินเดือน + ค่าทำงานวันหยุด − ขาด/ลา/สาย) สูงสุด 875/เดือน — แบ่งหัก 2 งวด</span>
        </span>
      </label>
      {socialSecurityEnabled && (
        <input
          type="number"
          min={0}
          step="0.01"
          placeholder="ยอดงวด 1 (ใช้ถึง ก.ย. 69)"
          value={socialSecurityAmountPeriod1}
          onChange={(e) => setSocialSecurityAmountPeriod1(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
      )}
      {socialSecurityEnabled && (
        <input
          type="number"
          min={0}
          step="0.01"
          placeholder="ยอดงวด 2 (ใช้ถึง ก.ย. 69)"
          value={socialSecurityAmountPeriod2}
          onChange={(e) => setSocialSecurityAmountPeriod2(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
      )}
      <label className="flex items-center gap-2 text-sm text-gray-600">
        <input type="checkbox" checked={withholdingTaxEnabled} onChange={(e) => setWithholdingTaxEnabled(e.target.checked)} />
        Freelance (หัก ณ ที่จ่าย 3%)
      </label>
      <input placeholder="หมายเหตุ" value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm md:col-span-2" />
      <input placeholder="ธนาคาร" value={bankName} onChange={(e) => setBankName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input placeholder="เลขบัญชี" value={bankAccountNumber} onChange={(e) => setBankAccountNumber(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input placeholder="ชื่อบัญชี (ถ้าต่างจากชื่อพนักงาน)" value={bankAccountName} onChange={(e) => setBankAccountName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm md:col-span-2" />
      {employeeType === "ROTATING" && (
        <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
          <option value="">ยังไม่ระบุห้องพัก</option>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.roomNumber} — {r.building === "TAOPOON" ? "ตึกเตาปูน" : "ตึกใหม่"}
            </option>
          ))}
        </select>
      )}
      {employeeType !== "ROTATING" && (
        <div className="col-span-full rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="mb-2 text-xs font-medium text-amber-800">สาขาที่คนนี้ไปได้ นอกจากสาขาประจำ (ใช้วิเคราะห์ว่าถ้าสาขาไหนขาดคน ส่งคนนี้ไปแทนได้ไหม)</p>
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
        {loading ? "กำลังเพิ่ม..." : "เพิ่มพนักงาน"}
      </button>
      {error && <p className="col-span-full text-xs text-red-600">{error}</p>}
    </form>
  );
}
