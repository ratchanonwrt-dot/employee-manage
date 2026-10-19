"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { hasPermission } from "@/lib/permissions";
import EffectiveFromSelect from "@/components/EffectiveFromSelect";
import { currentPayPeriodStart, payPeriodLabel } from "@/lib/payPeriods";
import { PAYMENT_CHANNEL_LABEL, OWN_ACCOUNT_LABEL, CASH_LABEL, channelSelectValue, parseChannelSelectValue, type PaymentAgentOption } from "@/lib/paymentChannel";
import { formatDate, formatDateTime } from "@/lib/dateFormat";

interface BranchOption {
  id: string;
  code: string;
  name: string;
  canRotate: boolean;
}

interface RoomOption {
  id: string;
  roomNumber: string;
  building: "TAOPOON" | "NEW_BUILDING";
}

interface Staff {
  id: string;
  name: string;
  phone: string | null;
  nationalId: string | null;
  address: string | null;
  branchId: string | null;
  branch: { code: string; name: string } | null;
  isActive: boolean;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  canWorkAlone: boolean;
  hasOwnVehicle: boolean;
  salary: number | null;
  isDailyRate: boolean;
  dailyRateAmount: number | null;
  socialSecurityEnabled: boolean;
  socialSecurityByWorkedDays: boolean;
  socialSecurityAmountPeriod1: number | null;
  socialSecurityAmountPeriod2: number | null;
  withholdingTaxEnabled: boolean;
  transportPerTrip: number | null;
  minDaysOffPerMonth: number;
  /** This person's own check-in start time ("HH:MM"), overriding the branch's
   * usual (or PT) open time — null = follow the branch as usual. */
  checkInStartTimeOverride: string | null;
  notes: string | null;
  allowedBranchIds: string[];
  roomId: string | null;
  room: { roomNumber: string } | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
  paymentChannel: string;
  paymentAgentId: string | null;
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
  effectiveFrom: string | null;
}

const changeFieldLabel: Record<string, string> = {
  name: "ชื่อ",
  phone: "เบอร์โทร",
  nationalId: "เลขบัตรประชาชน",
  address: "ที่อยู่",
  branchId: "สาขาประจำ",
  employeeType: "ประเภท",
  canWorkAlone: "ยืนคนเดียวได้",
  hasOwnVehicle: "มีรถส่วนตัว",
  salary: "เงินเดือน/ค่าแรง",
  isDailyRate: "รับเงินเป็นวัน (Daily Rate)",
  dailyRateAmount: "ค่าแรง/วัน (Daily Rate)",
  socialSecurityEnabled: "หักประกันสังคม",
  socialSecurityByWorkedDays: "ประกันสังคมคิดจากวันทำงานจริง",
  socialSecurityAmountPeriod1: "ยอดหักประกันสังคม (งวด 1)",
  socialSecurityAmountPeriod2: "ยอดหักประกันสังคม (งวด 2)",
  withholdingTaxEnabled: "หัก ณ ที่จ่าย 3%",
  transportPerTrip: "ค่ารถ/เที่ยว",
  minDaysOffPerMonth: "วันหยุดขั้นต่ำ/เดือน",
  checkInStartTimeOverride: "เวลาเข้างาน (รายคน)",
  notes: "หมายเหตุ",
  isActive: "สถานะการทำงาน",
  allowedBranchIds: "สาขาที่ไปได้เพิ่มเติม",
  roomId: "ห้องพัก (หอ)",
  bankName: "ธนาคาร",
  bankAccountNumber: "เลขบัญชี",
  bankAccountName: "ชื่อบัญชี",
  paymentChannel: "ช่องทางการรับเงิน",
  paymentAgentId: "ตัวแทนรับเงินโอน",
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

// Field -> permission key, mirrors src/lib/permissions.ts EMPLOYEE_FIELD_PERMISSION
const FIELD_PERMISSION: Record<string, string> = {
  name: "employee.edit.name",
  phone: "employee.edit.phone",
  nationalId: "employee.edit.idAndAddress",
  address: "employee.edit.idAndAddress",
  branchId: "employee.edit.branch",
  employeeType: "employee.edit.employeeType",
  canWorkAlone: "employee.edit.canWorkAlone",
  hasOwnVehicle: "employee.edit.hasOwnVehicle",
  salary: "employee.edit.salary",
  isDailyRate: "employee.edit.dailyRate",
  dailyRateAmount: "employee.edit.dailyRate",
  socialSecurityEnabled: "employee.edit.socialSecurity",
  socialSecurityAmountPeriod1: "employee.edit.socialSecurity",
  socialSecurityAmountPeriod2: "employee.edit.socialSecurity",
  withholdingTaxEnabled: "employee.edit.withholdingTax",
  transportPerTrip: "employee.edit.transportPerTrip",
  minDaysOffPerMonth: "employee.edit.minDaysOffPerMonth",
  checkInStartTimeOverride: "employee.edit.checkInStartTime",
  notes: "employee.edit.notes",
  allowedBranchIds: "employee.edit.allowedBranches",
  roomId: "employee.edit.room",
  bankName: "employee.edit.bankAccount",
  paymentChannel: "employee.edit.paymentChannel",
  bankAccountNumber: "employee.edit.bankAccount",
  bankAccountName: "employee.edit.bankAccount",
  isActive: "employee.edit.status",
};

export default function StaffRow({
  staff,
  branches,
  rooms,
  permissions,
  canViewDetail,
  showResigned,
  paymentAgents,
}: {
  staff: Staff;
  branches: BranchOption[];
  rooms: RoomOption[];
  permissions: Record<string, boolean>;
  canViewDetail: boolean;
  showResigned: boolean;
  paymentAgents: PaymentAgentOption[];
}) {
  const router = useRouter();
  const canEdit = (field: string) => hasPermission(permissions, FIELD_PERMISSION[field]);
  const canEditAnyField = Object.keys(FIELD_PERMISSION).some((f) => f !== "isActive" && canEdit(f));
  const canEditStatus = canEdit("isActive");

  const [editing, setEditing] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [name, setName] = useState(staff.name);
  const [phone, setPhone] = useState(staff.phone ?? "");
  const [nationalId, setNationalId] = useState(staff.nationalId ?? "");
  const [address, setAddress] = useState(staff.address ?? "");
  const [branchId, setBranchId] = useState(staff.branchId ?? "");
  const [employeeType, setEmployeeType] = useState(staff.employeeType);
  const [canWorkAlone, setCanWorkAlone] = useState(staff.canWorkAlone);
  const [hasOwnVehicle, setHasOwnVehicle] = useState(staff.hasOwnVehicle);
  const [salary, setSalary] = useState(staff.salary != null ? String(staff.salary) : "");
  const [salaryEffectiveFrom, setSalaryEffectiveFrom] = useState(currentPayPeriodStart("half"));
  const [isDailyRate, setIsDailyRate] = useState(staff.isDailyRate);
  const [dailyRateAmount, setDailyRateAmount] = useState(staff.dailyRateAmount != null ? String(staff.dailyRateAmount) : "");
  const [socialSecurityEnabled, setSocialSecurityEnabled] = useState(staff.socialSecurityEnabled);
  const [socialSecurityByWorkedDays, setSocialSecurityByWorkedDays] = useState(staff.socialSecurityByWorkedDays);
  const [socialSecurityAmountPeriod1, setSocialSecurityAmountPeriod1] = useState(staff.socialSecurityAmountPeriod1 != null ? String(staff.socialSecurityAmountPeriod1) : "");
  const [socialSecurityAmountPeriod2, setSocialSecurityAmountPeriod2] = useState(staff.socialSecurityAmountPeriod2 != null ? String(staff.socialSecurityAmountPeriod2) : "");
  const [withholdingTaxEnabled, setWithholdingTaxEnabled] = useState(staff.withholdingTaxEnabled);
  const [transportPerTrip, setTransportPerTrip] = useState(staff.transportPerTrip != null ? String(staff.transportPerTrip) : "");
  const [minDaysOff, setMinDaysOff] = useState(String(staff.minDaysOffPerMonth));
  const [checkInStartTimeOverride, setCheckInStartTimeOverride] = useState(staff.checkInStartTimeOverride ?? "");
  const [notes, setNotes] = useState(staff.notes ?? "");
  const [allowedBranches, setAllowedBranches] = useState<string[]>(staff.allowedBranchIds);
  const [roomId, setRoomId] = useState(staff.roomId ?? "");
  const [bankName, setBankName] = useState(staff.bankName ?? "");
  const [bankAccountNumber, setBankAccountNumber] = useState(staff.bankAccountNumber ?? "");
  const [bankAccountName, setBankAccountName] = useState(staff.bankAccountName ?? "");
  // "AGENT:<id>" for someone paid through a transfer agent, else OWN_ACCOUNT/CASH.
  const [paymentChannel, setPaymentChannel] = useState(channelSelectValue(staff, paymentAgents));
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
    if (field === "roomId") return rooms.find((r) => r.id === value)?.roomNumber ?? String(value);
    if (field === "employeeType") return typeLabel[value as Staff["employeeType"]] ?? String(value);
    if (field === "paymentChannel") return PAYMENT_CHANNEL_LABEL[value as keyof typeof PAYMENT_CHANNEL_LABEL] ?? String(value);
    if (field === "paymentAgentId") return paymentAgents.find((a) => a.id === value)?.label ?? String(value);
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
    const body: Record<string, unknown> = {};
    if (canEdit("name")) body.name = name;
    if (canEdit("phone")) body.phone = phone || null;
    if (canEdit("nationalId")) body.nationalId = nationalId || null;
    if (canEdit("address")) body.address = address || null;
    if (canEdit("branchId")) body.branchId = branchId || null;
    if (canEdit("employeeType")) body.employeeType = employeeType;
    if (canEdit("canWorkAlone")) body.canWorkAlone = canWorkAlone;
    if (canEdit("hasOwnVehicle")) body.hasOwnVehicle = hasOwnVehicle;
    if (canEdit("salary")) body.salary = salary ? Number(salary) : null;
    body.salaryEffectiveFrom = salaryEffectiveFrom;
    if (canEdit("isDailyRate")) body.isDailyRate = isDailyRate;
    if (canEdit("isDailyRate")) body.dailyRateAmount = isDailyRate && dailyRateAmount ? Number(dailyRateAmount) : null;
    if (canEdit("socialSecurityEnabled")) body.socialSecurityEnabled = socialSecurityEnabled;
    if (canEdit("socialSecurityEnabled")) body.socialSecurityByWorkedDays = socialSecurityByWorkedDays;
    if (canEdit("socialSecurityEnabled")) body.socialSecurityAmountPeriod1 = socialSecurityEnabled && socialSecurityAmountPeriod1 ? Number(socialSecurityAmountPeriod1) : null;
    if (canEdit("socialSecurityEnabled")) body.socialSecurityAmountPeriod2 = socialSecurityEnabled && socialSecurityAmountPeriod2 ? Number(socialSecurityAmountPeriod2) : null;
    if (canEdit("withholdingTaxEnabled")) body.withholdingTaxEnabled = withholdingTaxEnabled;
    if (canEdit("transportPerTrip")) body.transportPerTrip = transportPerTrip ? Number(transportPerTrip) : null;
    if (canEdit("minDaysOffPerMonth")) body.minDaysOffPerMonth = minDaysOff ? Number(minDaysOff) : undefined;
    if (canEdit("checkInStartTimeOverride")) body.checkInStartTimeOverride = checkInStartTimeOverride || null;
    if (canEdit("notes")) body.notes = notes || null;
    if (canEdit("allowedBranchIds")) body.allowedBranchIds = allowedBranches;
    if (canEdit("roomId")) body.roomId = roomId || null;
    if (canEdit("bankName")) body.bankName = bankName || null;
    if (canEdit("bankAccountNumber")) body.bankAccountNumber = bankAccountNumber || null;
    if (canEdit("bankAccountName")) body.bankAccountName = bankAccountName || null;
    if (canEdit("paymentChannel")) Object.assign(body, parseChannelSelectValue(paymentChannel));

    const res = await fetch(`/api/staff/${staff.id}`, {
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
          {staff.withholdingTaxEnabled && (
            <span className="ml-1 rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-bold text-purple-700">Freelance</span>
          )}
          {staff.checkInStartTimeOverride && (
            <p className="mt-0.5 text-[11px] text-gray-400" title="เวลาเข้างานเฉพาะคนนี้">
              เข้า {staff.checkInStartTimeOverride}
            </p>
          )}
        </td>
        <td className="px-4 py-2 text-gray-500">
          {staff.isDailyRate && staff.dailyRateAmount != null
            ? `${Number(staff.dailyRateAmount).toLocaleString()}/วัน (Daily Rate)`
            : staff.salary != null
              ? `${Number(staff.salary).toLocaleString()}${staff.employeeType === "PART_TIME" ? "/วัน" : "/ด."}`
              : "-"}
        </td>
        <td className="px-4 py-2 text-gray-500">{staff.transportPerTrip != null ? `${Number(staff.transportPerTrip).toLocaleString()}` : "-"}</td>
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
              <button onClick={toggleHistory} className="ml-2 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
                {showHistory ? "ซ่อนประวัติ" : "ประวัติย้ายสาขา"}
              </button>
              <button onClick={toggleEditHistory} className="ml-2 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
                {showEditHistory ? "ซ่อนประวัติแก้ไข" : "ประวัติแก้ไข"}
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
                    {formatDateTime(h.createdAt)} — {h.fromBranch ? h.fromBranch.name : "ยังไม่ระบุ"} → {h.toBranch ? h.toBranch.name : "ยังไม่ระบุ"} (โดย {h.changedByUser.name})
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
                      {formatDateTime(h.createdAt)} — {actionLabel[h.action]} (โดย {h.changedByUser.name})
                      {h.effectiveFrom && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">มีผลตั้งแต่{payPeriodLabel(h.effectiveFrom)}</span>}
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
              {canEdit("branchId") && (
                <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                  <option value="">ยังไม่ระบุสาขา</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              )}
              {canEdit("employeeType") && (
                <select value={employeeType} onChange={(e) => setEmployeeType(e.target.value as typeof employeeType)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                  <option value="ROTATING">1 — หอ (สลับสาขาได้)</option>
                  <option value="FIXED">2 — อยู่นอก (ตายตัว)</option>
                  <option value="PART_TIME">PT — พาร์ทไทม์</option>
                </select>
              )}
              {canEdit("salary") && (
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder={employeeType === "PART_TIME" ? "ค่าแรง/วัน (บาท)" : "เงินเดือน/เดือน (บาท)"}
                  value={salary}
                  onChange={(e) => setSalary(e.target.value)}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              )}
              {canEdit("transportPerTrip") && (
                <input type="number" min={0} step="0.01" placeholder="ค่ารถ/เที่ยว (บาท)" value={transportPerTrip} onChange={(e) => setTransportPerTrip(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              )}
              {canEdit("isDailyRate") && employeeType !== "PART_TIME" && (
                <label className="flex items-center gap-2 text-sm text-gray-600">
                  <input type="checkbox" checked={isDailyRate} onChange={(e) => setIsDailyRate(e.target.checked)} />
                  รับเงินเป็นวัน (Daily Rate)
                </label>
              )}
              {canEdit("isDailyRate") && employeeType !== "PART_TIME" && isDailyRate && (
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
              {((canEdit("salary") && (salary ? Number(salary) : null) !== (staff.salary ?? null)) ||
                (canEdit("isDailyRate") && (isDailyRate && dailyRateAmount ? Number(dailyRateAmount) : null) !== (staff.dailyRateAmount ?? null))) && (
                <EffectiveFromSelect kind="half" value={salaryEffectiveFrom} onChange={setSalaryEffectiveFrom} />
              )}
              {canEdit("socialSecurityEnabled") && (
                <label className="flex items-center gap-2 text-sm text-gray-600">
                  <input type="checkbox" checked={socialSecurityEnabled} onChange={(e) => setSocialSecurityEnabled(e.target.checked)} />
                  <span>
                    หักประกันสังคม (ผู้ประกันตน)
                    <span className="block text-[11px] font-normal text-emerald-700">ตั้งแต่ ต.ค. 69: ระบบคิดให้อัตโนมัติ 5% ของค่าจ้างที่ได้รับจริง (หักขาด/ลา/สายแล้ว) สูงสุด 875/เดือน — แบ่งหัก 2 งวด</span>
                  </span>
                </label>
              )}
              {canEdit("socialSecurityEnabled") && socialSecurityEnabled && (
                <label className="col-span-full flex items-center gap-2 text-sm text-gray-600">
                  <input type="checkbox" checked={socialSecurityByWorkedDays} onChange={(e) => setSocialSecurityByWorkedDays(e.target.checked)} />
                  <span>
                    คิดประกันสังคมจากวันทำงานจริง × ค่าแรงรายวัน (เฉพาะคนนี้)
                    <span className="block text-[11px] font-normal text-gray-500">
                      ไม่รวมวันที่ได้ค่าทำงานวันหยุด (2 แรง) / OT / เงินได้อื่นๆ — งวด 1 หัก 5% ของงวดนั้น, งวด 2 หักส่วนที่เหลือไม่เกิน 875
                    </span>
                  </span>
                </label>
              )}
              {canEdit("socialSecurityEnabled") && socialSecurityEnabled && (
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
              {canEdit("socialSecurityEnabled") && socialSecurityEnabled && (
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
              {canEdit("withholdingTaxEnabled") && (
                <label className="flex items-center gap-2 text-sm text-gray-600">
                  <input type="checkbox" checked={withholdingTaxEnabled} onChange={(e) => setWithholdingTaxEnabled(e.target.checked)} />
                  Freelance (หัก ณ ที่จ่าย 3%)
                </label>
              )}
              {canEdit("minDaysOffPerMonth") && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-gray-500" title="วันหยุดขั้นต่ำ/เดือน (กฎหมายแรงงาน)">
                    วันหยุดขั้นต่ำ/เดือน
                  </label>
                  <input type="number" min={0} max={31} value={minDaysOff} onChange={(e) => setMinDaysOff(e.target.value)} className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
                </div>
              )}
              {canEdit("checkInStartTimeOverride") && (
                <div>
                  <label
                    className="mb-1 block text-xs font-bold text-gray-500"
                    title="ใช้เมื่อคนนี้เข้างานเวลาต่างจากคนอื่นที่สาขาเดียวกัน (พบบ่อยกับ PT) — เว้นว่างไว้ถ้าเข้าเวลาเดียวกับคนอื่น"
                  >
                    เวลาเข้างาน (ถ้าต่างจากคนอื่น)
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="time"
                      value={checkInStartTimeOverride}
                      onChange={(e) => setCheckInStartTimeOverride(e.target.value)}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    />
                    {checkInStartTimeOverride && (
                      <button type="button" onClick={() => setCheckInStartTimeOverride("")} className="text-gray-400 hover:text-gray-600">
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              )}
              {canEdit("canWorkAlone") && (
                <label className="flex items-center gap-2 text-sm text-gray-600">
                  <input type="checkbox" checked={canWorkAlone} onChange={(e) => setCanWorkAlone(e.target.checked)} />
                  ยืนคนเดียวได้
                </label>
              )}
              {canEdit("hasOwnVehicle") && (
                <label className="flex items-center gap-2 text-sm text-gray-600">
                  <input type="checkbox" checked={hasOwnVehicle} onChange={(e) => setHasOwnVehicle(e.target.checked)} />
                  มีรถส่วนตัว
                </label>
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
              {canEdit("paymentChannel") && (
                <select value={paymentChannel} onChange={(e) => setPaymentChannel(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                  <option value="OWN_ACCOUNT">ช่องทางรับเงิน: {OWN_ACCOUNT_LABEL}</option>
                  <option value="CASH">ช่องทางรับเงิน: {CASH_LABEL}</option>
                  {/* ตัวแทนที่ปิดใช้งานแล้วยังโชว์เฉพาะถ้าคนนี้ผูกอยู่ ไม่งั้นค่าที่บันทึกไว้จะหายจาก dropdown */}
                  {paymentAgents
                    .filter((a) => a.isActive || paymentChannel === `AGENT:${a.id}`)
                    .map((a) => (
                      <option key={a.id} value={`AGENT:${a.id}`}>
                        ช่องทางรับเงิน: {a.label}
                        {a.isActive ? "" : " (ปิดใช้งาน)"}
                      </option>
                    ))}
                </select>
              )}
              {canEdit("roomId") && employeeType === "ROTATING" && (
                <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                  <option value="">ยังไม่ระบุห้องพัก</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.roomNumber} — {r.building === "TAOPOON" ? "ตึกเตาปูน" : "ตึกใหม่"}
                    </option>
                  ))}
                </select>
              )}
              {canEdit("allowedBranchIds") && (
                <div className="col-span-full rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <p className="mb-2 text-xs font-medium text-amber-800">
                    {employeeType === "ROTATING"
                      ? "สาขาที่เดินทางด้วยรถไฟไม่ได้ แต่ให้คนนี้ไปได้ (สาขาที่รถไฟไปได้ ไปได้อยู่แล้ว)"
                      : "สาขาที่คนนี้ไปได้ นอกจากสาขาประจำ"}
                  </p>
                  <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 md:grid-cols-4">
                    {/* A หอ (ROTATING) person can already go to every canRotate branch, so
                        listing those would be noise — keep any already-ticked one visible. */}
                    {branches.filter((b) => employeeType !== "ROTATING" || !b.canRotate || allowedBranches.includes(b.id)).map((b) => (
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
