"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface RoomOption {
  id: string;
  roomNumber: string;
  location: "INSIDE_FACTORY" | "OUTSIDE_FACTORY";
}

interface TeamOption {
  id: string;
  name: string;
}

type Position = "PACKING" | "MACHINE" | "STOCK" | "RECIPE" | "OFFICER";

const positionLabel: Record<Position, string> = {
  PACKING: "Packing (แพ็คแป้ง)",
  MACHINE: "Machine (นั่งเครื่อง)",
  STOCK: "Stock (จัด Stock)",
  RECIPE: "Recipe (ผสมแป้ง)",
  OFFICER: "Officer (ผู้ดูแล)",
};

export default function AddFactoryEmployeeForm({ rooms, teams }: { rooms: RoomOption[]; teams: TeamOption[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [address, setAddress] = useState("");
  const [position, setPosition] = useState<Position>("PACKING");
  const [salary, setSalary] = useState("");
  const [socialSecurityEnabled, setSocialSecurityEnabled] = useState(false);
  const [socialSecurityAmountPeriod1, setSocialSecurityAmountPeriod1] = useState("");
  const [socialSecurityAmountPeriod2, setSocialSecurityAmountPeriod2] = useState("");
  const [withholdingTaxEnabled, setWithholdingTaxEnabled] = useState(false);
  const [otHourlyRate, setOtHourlyRate] = useState("");
  const [roomId, setRoomId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [notes, setNotes] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankAccountName, setBankAccountName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Position (หน้าที่) only applies to Crepe Team — Candy/Office Team members
  // don't get a duty breakdown.
  const isCrepeTeam = teams.find((t) => t.id === teamId)?.name === "Crepe Team";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await fetch("/api/factory/employees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        phone: phone || undefined,
        nationalId: nationalId || undefined,
        address: address || undefined,
        position: isCrepeTeam ? position : undefined,
        salary: salary ? Number(salary) : undefined,
        socialSecurityEnabled,
        socialSecurityAmountPeriod1: socialSecurityEnabled && socialSecurityAmountPeriod1 ? Number(socialSecurityAmountPeriod1) : undefined,
        socialSecurityAmountPeriod2: socialSecurityEnabled && socialSecurityAmountPeriod2 ? Number(socialSecurityAmountPeriod2) : undefined,
        withholdingTaxEnabled,
        otHourlyRate: otHourlyRate ? Number(otHourlyRate) : undefined,
        roomId: roomId || undefined,
        teamId: teamId || undefined,
        notes: notes || undefined,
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
    setSocialSecurityEnabled(false);
    setSocialSecurityAmountPeriod1("");
    setSocialSecurityAmountPeriod2("");
    setWithholdingTaxEnabled(false);
    setOtHourlyRate("");
    setNotes("");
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
      <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
        <option value="">ยังไม่ระบุทีม</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      {isCrepeTeam && (
        <select value={position} onChange={(e) => setPosition(e.target.value as Position)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
          {Object.entries(positionLabel).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      )}
      <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
        <option value="">ยังไม่ระบุห้อง</option>
        {rooms.map((r) => (
          <option key={r.id} value={r.id}>
            {r.roomNumber} ({r.location === "INSIDE_FACTORY" ? "ในโรงงาน" : "นอกโรงงาน"})
          </option>
        ))}
      </select>
      <input
        type="number"
        min={0}
        step="0.01"
        placeholder="เงินเดือน (บาท)"
        value={salary}
        onChange={(e) => setSalary(e.target.value)}
        className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
      />
      <input
        type="number"
        min={0}
        step="0.01"
        placeholder="อัตรา OT/ชั่วโมง (บาท)"
        value={otHourlyRate}
        onChange={(e) => setOtHourlyRate(e.target.value)}
        className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
      />
      <input placeholder="หมายเหตุ" value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm md:col-span-2" />
      <input placeholder="ธนาคาร" value={bankName} onChange={(e) => setBankName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input placeholder="เลขบัญชี" value={bankAccountNumber} onChange={(e) => setBankAccountNumber(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input placeholder="ชื่อบัญชี (ถ้าต่างจากชื่อพนักงาน)" value={bankAccountName} onChange={(e) => setBankAccountName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm md:col-span-2" />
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
      <button type="submit" disabled={loading} className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
        {loading ? "กำลังเพิ่ม..." : "เพิ่มพนักงานโรงงาน"}
      </button>
      {error && <p className="col-span-full text-xs text-red-600">{error}</p>}
    </form>
  );
}
