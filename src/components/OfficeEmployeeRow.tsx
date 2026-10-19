"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/lib/permissions";
import EffectiveFromSelect from "@/components/EffectiveFromSelect";
import { currentPayPeriodStart, payPeriodLabel } from "@/lib/payPeriods";
import { formatDateTime } from "@/lib/dateFormat";

interface OfficeEmployee {
  id: string;
  name: string;
  phone: string | null;
  nationalId: string | null;
  address: string | null;
  position: string | null;
  salary: number | null;
  isFreelance: boolean;
  socialSecurityEnabled: boolean;
  socialSecurityAmount: number | null;
  otherIncomeAmount: number | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
  notes: string | null;
  isActive: boolean;
}

interface ChangeLogEntry {
  id: string;
  createdAt: string;
  action: "CREATE" | "UPDATE" | "RESIGN" | "RESTORE";
  changes: Record<string, { from: unknown; to: unknown }>;
  changedByUser: { name: string };
  effectiveFrom: string | null;
}

const changeFieldLabel: Record<string, string> = {
  name: "ชื่อ",
  phone: "เบอร์โทร",
  nationalId: "เลขบัตรประชาชน",
  address: "ที่อยู่",
  position: "ตำแหน่งงาน",
  salary: "เงินเดือน",
  isFreelance: "สถานะ Freelance",
  socialSecurityEnabled: "หักประกันสังคม",
  socialSecurityAmount: "ยอดหักประกันสังคม",
  otherIncomeAmount: "รายได้อื่นๆ",
  bankName: "ธนาคาร",
  bankAccountNumber: "เลขบัญชี",
  bankAccountName: "ชื่อบัญชี",
  notes: "หมายเหตุ",
  isActive: "สถานะการทำงาน",
  hireDate: "วันที่เริ่มงาน",
  resignDate: "วันที่ลาออก",
};

const actionLabel: Record<ChangeLogEntry["action"], string> = {
  CREATE: "สร้างข้อมูล",
  UPDATE: "แก้ไขข้อมูล",
  RESIGN: "ลบออกจากรายชื่อ",
  RESTORE: "กู้คืน",
};

// Field -> permission key, mirrors src/lib/permissions.ts OFFICE_EMPLOYEE_FIELD_PERMISSION
const FIELD_PERMISSION: Record<string, string> = {
  name: "office.employee.edit.name",
  phone: "office.employee.edit.phone",
  nationalId: "office.employee.edit.idAndAddress",
  address: "office.employee.edit.idAndAddress",
  position: "office.employee.edit.position",
  salary: "office.employee.edit.salary",
  isFreelance: "office.employee.edit.freelance",
  socialSecurityEnabled: "office.employee.edit.socialSecurity",
  socialSecurityAmount: "office.employee.edit.socialSecurity",
  otherIncomeAmount: "office.employee.edit.otherIncome",
  notes: "office.employee.edit.notes",
  isActive: "office.employee.edit.status",
  bankName: "office.employee.edit.bankAccount",
  bankAccountNumber: "office.employee.edit.bankAccount",
  bankAccountName: "office.employee.edit.bankAccount",
};

export default function OfficeEmployeeRow({
  employee,
  permissions,
  showResigned,
}: {
  employee: OfficeEmployee;
  permissions: Record<string, boolean>;
  showResigned: boolean;
}) {
  const router = useRouter();
  const canEdit = (field: string) => hasPermission(permissions, FIELD_PERMISSION[field]);
  const canEditAnyField = Object.keys(FIELD_PERMISSION).some((f) => f !== "isActive" && canEdit(f));
  const canEditStatus = canEdit("isActive");

  const [editing, setEditing] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [name, setName] = useState(employee.name);
  const [phone, setPhone] = useState(employee.phone ?? "");
  const [nationalId, setNationalId] = useState(employee.nationalId ?? "");
  const [address, setAddress] = useState(employee.address ?? "");
  const [position, setPosition] = useState(employee.position ?? "");
  const [salary, setSalary] = useState(employee.salary != null ? String(employee.salary) : "");
  const [salaryEffectiveFrom, setSalaryEffectiveFrom] = useState(currentPayPeriodStart("month"));
  const [isFreelance, setIsFreelance] = useState(employee.isFreelance);
  const [socialSecurityEnabled, setSocialSecurityEnabled] = useState(employee.socialSecurityEnabled);
  const [socialSecurityAmount, setSocialSecurityAmount] = useState(employee.socialSecurityAmount != null ? String(employee.socialSecurityAmount) : "");
  const [otherIncomeAmount, setOtherIncomeAmount] = useState(employee.otherIncomeAmount != null ? String(employee.otherIncomeAmount) : "");
  const [bankName, setBankName] = useState(employee.bankName ?? "");
  const [bankAccountNumber, setBankAccountNumber] = useState(employee.bankAccountNumber ?? "");
  const [bankAccountName, setBankAccountName] = useState(employee.bankAccountName ?? "");
  const [notes, setNotes] = useState(employee.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [showEditHistory, setShowEditHistory] = useState(false);
  const [editHistory, setEditHistory] = useState<ChangeLogEntry[] | null>(null);
  const [editHistoryLoading, setEditHistoryLoading] = useState(false);

  function formatChangeValue(value: unknown): string {
    if (value === null || value === undefined) return "-";
    if (typeof value === "boolean") return value ? "ใช่" : "ไม่ใช่";
    return String(value);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const body: Record<string, unknown> = {};
    if (canEdit("name")) body.name = name;
    if (canEdit("phone")) body.phone = phone || null;
    if (canEdit("nationalId")) body.nationalId = nationalId || null;
    if (canEdit("address")) body.address = address || null;
    if (canEdit("position")) body.position = position || null;
    if (canEdit("salary")) body.salary = salary ? Number(salary) : null;
    body.salaryEffectiveFrom = salaryEffectiveFrom;
    if (canEdit("isFreelance")) body.isFreelance = isFreelance;
    if (canEdit("socialSecurityEnabled")) body.socialSecurityEnabled = socialSecurityEnabled;
    if (canEdit("socialSecurityEnabled")) body.socialSecurityAmount = socialSecurityEnabled && socialSecurityAmount ? Number(socialSecurityAmount) : null;
    if (canEdit("otherIncomeAmount")) body.otherIncomeAmount = otherIncomeAmount ? Number(otherIncomeAmount) : null;
    if (canEdit("bankName")) body.bankName = bankName || null;
    if (canEdit("bankAccountNumber")) body.bankAccountNumber = bankAccountNumber || null;
    if (canEdit("bankAccountName")) body.bankAccountName = bankAccountName || null;
    if (canEdit("notes")) body.notes = notes || null;

    const res = await fetch(`/api/office/employees/${employee.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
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

  async function toggleEditHistory() {
    const next = !showEditHistory;
    setShowEditHistory(next);
    if (next && editHistory === null) {
      setEditHistoryLoading(true);
      const res = await fetch(`/api/office/employees/${employee.id}/history`);
      const data = await res.json();
      setEditHistory(res.ok ? data.history : []);
      setEditHistoryLoading(false);
    }
  }

  async function handleResign() {
    if (!confirm(`ยืนยันลบ "${employee.name}" ออกจากรายชื่อพนักงานออฟฟิส?`)) return;
    setStatusLoading(true);
    await fetch(`/api/office/employees/${employee.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: false }),
    });
    setStatusLoading(false);
    router.refresh();
  }

  async function handleRestore() {
    setStatusLoading(true);
    await fetch(`/api/office/employees/${employee.id}`, {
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
        <td className="px-4 py-2 font-bold text-gray-800">{employee.name}</td>
        <td className="px-4 py-2 text-gray-500">
          {employee.position ?? "-"}
          {employee.isFreelance && (
            <span className="ml-2 rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-bold text-purple-700">Freelance</span>
          )}
        </td>
        <td className="px-4 py-2 text-gray-500">
          {employee.salary != null ? `${Number(employee.salary).toLocaleString()}/ด.` : "-"}
          {employee.socialSecurityEnabled && (
            <p className="text-[11px] text-gray-400">
              หัก ปกส. {employee.socialSecurityAmount != null ? `${Number(employee.socialSecurityAmount).toLocaleString()} บ.` : "-"}
            </p>
          )}
          {employee.otherIncomeAmount != null && Number(employee.otherIncomeAmount) > 0 && (
            <p className="text-[11px] text-gray-400">รายได้อื่นๆ +{Number(employee.otherIncomeAmount).toLocaleString()} บ.</p>
          )}
        </td>
        <td className="whitespace-nowrap px-4 py-2">
          {showResigned ? (
            canEditStatus && (
              <button onClick={handleRestore} disabled={statusLoading} className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700 disabled:opacity-50">
                {statusLoading ? "..." : "กู้คืน"}
              </button>
            )
          ) : (
            <>
              {canEditAnyField && (
                <button onClick={() => setEditing((v) => !v)} className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
                  {editing ? "ยกเลิก" : "แก้ไข"}
                </button>
              )}
              <button onClick={toggleEditHistory} className="ml-2 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
                {showEditHistory ? "ซ่อนประวัติ" : "ประวัติแก้ไข"}
              </button>
              {canEditStatus && (
                <button onClick={handleResign} disabled={statusLoading} className="ml-2 rounded-full bg-red-100 px-3 py-1 text-xs font-medium text-red-600 disabled:opacity-50">
                  {statusLoading ? "..." : "ลบ"}
                </button>
              )}
            </>
          )}
        </td>
      </tr>
      {showEditHistory && (
        <tr className="border-t border-gray-100 bg-gray-50">
          <td colSpan={4} className="px-4 py-3 text-xs text-gray-600">
            {editHistoryLoading ? (
              "กำลังโหลด..."
            ) : !editHistory || editHistory.length === 0 ? (
              "ยังไม่มีประวัติการแก้ไข"
            ) : (
              <ul className="space-y-2">
                {editHistory.map((h) => (
                  <li key={h.id}>
                    <span className="font-bold text-gray-700">
                      {formatDateTime(h.createdAt)} — {actionLabel[h.action]} (โดย {h.changedByUser.name})
                      {h.effectiveFrom && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">มีผลตั้งแต่{payPeriodLabel(h.effectiveFrom)}</span>}
                    </span>
                    {Object.keys(h.changes).length > 0 && (
                      <ul className="ml-4 mt-1 list-disc space-y-0.5">
                        {Object.entries(h.changes).map(([field, { from, to }]) => (
                          <li key={field}>
                            {changeFieldLabel[field] ?? field}: {formatChangeValue(from)} → {formatChangeValue(to)}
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
          <td colSpan={4} className="px-4 py-3">
            <form onSubmit={handleSave} className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {canEdit("name") && (
                <input required placeholder="ชื่อ-นามสกุล" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              )}
              {canEdit("phone") && (
                <input placeholder="เบอร์โทร" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              )}
              {canEdit("nationalId") && (
                <input placeholder="เลขบัตรประชาชน" value={nationalId} onChange={(e) => setNationalId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              )}
              {canEdit("address") && (
                <input placeholder="ที่อยู่" value={address} onChange={(e) => setAddress(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              )}
              {canEdit("position") && (
                <input placeholder="ตำแหน่งงาน" value={position} onChange={(e) => setPosition(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              )}
              {canEdit("salary") && (
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="เงินเดือน (บาท)"
                  value={salary}
                  onChange={(e) => setSalary(e.target.value)}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              )}
              {canEdit("salary") && (salary ? Number(salary) : null) !== (employee.salary ?? null) && (
                <EffectiveFromSelect kind="month" value={salaryEffectiveFrom} onChange={setSalaryEffectiveFrom} />
              )}
              {canEdit("isFreelance") && (
                <label className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700">
                  <input type="checkbox" checked={isFreelance} onChange={(e) => setIsFreelance(e.target.checked)} />
                  Freelance (หัก ณ ที่จ่าย 3%)
                </label>
              )}
              {canEdit("socialSecurityEnabled") && (
                <label className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700">
                  <input type="checkbox" checked={socialSecurityEnabled} onChange={(e) => setSocialSecurityEnabled(e.target.checked)} />
                  <span>
                    หักประกันสังคม (ผู้ประกันตน)
                    <span className="block text-[11px] font-normal text-emerald-700">ตั้งแต่ ต.ค. 69: ระบบคิดให้อัตโนมัติ 5% ของค่าจ้างที่ได้รับจริง (เงินเดือน + ค่าทำงานวันหยุด − ขาด/ลา/สาย) สูงสุด 875/เดือน</span>
                  </span>
                </label>
              )}
              {canEdit("socialSecurityEnabled") && socialSecurityEnabled && (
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
              {canEdit("otherIncomeAmount") && (
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="รายได้อื่นๆ/เดือน (ค่ารถ/ค่าเดินทาง)"
                  value={otherIncomeAmount}
                  onChange={(e) => setOtherIncomeAmount(e.target.value)}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              )}
              {canEdit("notes") && (
                <input placeholder="หมายเหตุ" value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              )}
              {canEdit("bankName") && (
                <input placeholder="ธนาคาร" value={bankName} onChange={(e) => setBankName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              )}
              {canEdit("bankAccountNumber") && (
                <input placeholder="เลขบัญชี" value={bankAccountNumber} onChange={(e) => setBankAccountNumber(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              )}
              {canEdit("bankAccountName") && (
                <input placeholder="ชื่อบัญชี (ถ้าต่างจากชื่อพนักงาน)" value={bankAccountName} onChange={(e) => setBankAccountName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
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
