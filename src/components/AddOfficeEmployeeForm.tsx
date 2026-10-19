"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AddOfficeEmployeeForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [address, setAddress] = useState("");
  const [position, setPosition] = useState("");
  const [salary, setSalary] = useState("");
  const [isFreelance, setIsFreelance] = useState(false);
  const [socialSecurityEnabled, setSocialSecurityEnabled] = useState(false);
  const [socialSecurityAmount, setSocialSecurityAmount] = useState("");
  const [otherIncomeAmount, setOtherIncomeAmount] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankAccountName, setBankAccountName] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await fetch("/api/office/employees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        phone: phone || undefined,
        nationalId: nationalId || undefined,
        address: address || undefined,
        position: position || undefined,
        salary: salary ? Number(salary) : undefined,
        isFreelance,
        socialSecurityEnabled,
        socialSecurityAmount: socialSecurityEnabled && socialSecurityAmount ? Number(socialSecurityAmount) : undefined,
        otherIncomeAmount: otherIncomeAmount ? Number(otherIncomeAmount) : undefined,
        bankName: bankName || undefined,
        bankAccountNumber: bankAccountNumber || undefined,
        bankAccountName: bankAccountName || undefined,
        notes: notes || undefined,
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
    setPosition("");
    setSalary("");
    setIsFreelance(false);
    setSocialSecurityEnabled(false);
    setSocialSecurityAmount("");
    setOtherIncomeAmount("");
    setBankName("");
    setBankAccountNumber("");
    setBankAccountName("");
    setNotes("");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3 rounded-xl border border-gray-200 bg-white p-4 md:grid-cols-4">
      <input required placeholder="ชื่อ-นามสกุล" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input placeholder="เบอร์โทร" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input placeholder="เลขบัตรประชาชน" value={nationalId} onChange={(e) => setNationalId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input placeholder="ที่อยู่" value={address} onChange={(e) => setAddress(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm md:col-span-2" />
      <input placeholder="ตำแหน่งงาน" value={position} onChange={(e) => setPosition(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input
        type="number"
        min={0}
        step="0.01"
        placeholder="เงินเดือน (บาท)"
        value={salary}
        onChange={(e) => setSalary(e.target.value)}
        className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
      />
      <label className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700">
        <input type="checkbox" checked={isFreelance} onChange={(e) => setIsFreelance(e.target.checked)} />
        Freelance (หัก ณ ที่จ่าย 3%)
      </label>
      <label className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700">
        <input type="checkbox" checked={socialSecurityEnabled} onChange={(e) => setSocialSecurityEnabled(e.target.checked)} />
        <span>
          หักประกันสังคม (ผู้ประกันตน)
          <span className="block text-[11px] font-normal text-emerald-700">ตั้งแต่ ต.ค. 69: ระบบคิดให้อัตโนมัติ 5% ของค่าจ้างที่ได้รับจริง (เงินเดือน + ค่าทำงานวันหยุด − ขาด/ลา/สาย) สูงสุด 875/เดือน</span>
        </span>
      </label>
      {socialSecurityEnabled && (
        <input
          type="number"
          min={0}
          step="0.01"
          placeholder="ยอด/เดือน (ใช้ถึง ก.ย. 69)"
          value={socialSecurityAmount}
          onChange={(e) => setSocialSecurityAmount(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
      )}
      <input
        type="number"
        min={0}
        step="0.01"
        placeholder="รายได้อื่นๆ/เดือน (ค่ารถ/ค่าเดินทาง)"
        value={otherIncomeAmount}
        onChange={(e) => setOtherIncomeAmount(e.target.value)}
        className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
      />
      <input placeholder="หมายเหตุ" value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm md:col-span-2" />
      <input placeholder="ธนาคาร" value={bankName} onChange={(e) => setBankName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input placeholder="เลขบัญชี" value={bankAccountNumber} onChange={(e) => setBankAccountNumber(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input placeholder="ชื่อบัญชี (ถ้าต่างจากชื่อพนักงาน)" value={bankAccountName} onChange={(e) => setBankAccountName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm md:col-span-2" />
      <button type="submit" disabled={loading} className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
        {loading ? "กำลังเพิ่ม..." : "เพิ่มพนักงานออฟฟิส"}
      </button>
      {error && <p className="col-span-full text-xs text-red-600">{error}</p>}
    </form>
  );
}
