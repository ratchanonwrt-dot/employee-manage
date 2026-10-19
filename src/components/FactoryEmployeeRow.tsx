"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/lib/permissions";
import EffectiveFromSelect from "@/components/EffectiveFromSelect";
import { currentPayPeriodStart, payPeriodLabel } from "@/lib/payPeriods";
import { teamBadgeClass } from "@/lib/teamColors";
import { PAYMENT_CHANNEL_LABEL, OWN_ACCOUNT_LABEL, CASH_LABEL, channelSelectValue, parseChannelSelectValue, type PaymentAgentOption } from "@/lib/paymentChannel";
import { formatDateTime } from "@/lib/dateFormat";

interface RoomOption {
  id: string;
  roomNumber: string;
  location: "INSIDE_FACTORY" | "OUTSIDE_FACTORY";
}

interface TeamOption {
  id: string;
  name: string;
  /** The team's default shift, shown as the fallback behind a per-person override. */
  startTime: string;
  endTime: string;
}

type Position = "PACKING" | "MACHINE" | "STOCK" | "RECIPE" | "OFFICER";

interface FactoryEmployee {
  id: string;
  name: string;
  phone: string | null;
  nationalId: string | null;
  address: string | null;
  position: Position | null;
  salary: number | null;
  socialSecurityEnabled: boolean;
  socialSecurityAmountPeriod1: number | null;
  socialSecurityAmountPeriod2: number | null;
  withholdingTaxEnabled: boolean;
  otHourlyRate: number | null;
  /** Per-person shift override; null = follow the team's hours. */
  shiftStartTime: string | null;
  shiftEndTime: string | null;
  roomId: string | null;
  room: { roomNumber: string } | null;
  teamId: string | null;
  team: { name: string } | null;
  notes: string | null;
  paymentChannel: string;
  paymentAgentId: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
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

const positionLabel: Record<Position, string> = {
  PACKING: "Packing (แพ็คแป้ง)",
  MACHINE: "Machine (นั่งเครื่อง)",
  STOCK: "Stock (จัด Stock)",
  RECIPE: "Recipe (ผสมแป้ง)",
  OFFICER: "Officer (ผู้ดูแล)",
};

const changeFieldLabel: Record<string, string> = {
  name: "ชื่อ",
  phone: "เบอร์โทร",
  nationalId: "เลขบัตรประชาชน",
  address: "ที่อยู่",
  position: "ตำแหน่ง",
  salary: "เงินเดือน",
  socialSecurityEnabled: "หักประกันสังคม",
  socialSecurityAmountPeriod1: "ยอดหักประกันสังคม (งวด 1)",
  socialSecurityAmountPeriod2: "ยอดหักประกันสังคม (งวด 2)",
  withholdingTaxEnabled: "หัก ณ ที่จ่าย 3%",
  otHourlyRate: "อัตรา OT/ชั่วโมง",
  shiftStartTime: "เวลาเข้ากะ (เฉพาะคนนี้)",
  shiftEndTime: "เวลาออกกะ (เฉพาะคนนี้)",
  roomId: "ห้องพัก",
  teamId: "ทีมงาน",
  notes: "หมายเหตุ",
  paymentChannel: "ช่องทางการรับเงิน",
  paymentAgentId: "ตัวแทนรับเงินโอน",
  bankName: "ธนาคาร",
  bankAccountNumber: "เลขบัญชี",
  bankAccountName: "ชื่อบัญชี",
  isActive: "สถานะการทำงาน",
};

const actionLabel: Record<ChangeLogEntry["action"], string> = {
  CREATE: "สร้างข้อมูล",
  UPDATE: "แก้ไขข้อมูล",
  RESIGN: "ลบออกจากรายชื่อ",
  RESTORE: "กู้คืน",
};

// Field -> permission key, mirrors src/lib/permissions.ts FACTORY_EMPLOYEE_FIELD_PERMISSION
const FIELD_PERMISSION: Record<string, string> = {
  name: "factory.employee.edit.name",
  phone: "factory.employee.edit.phone",
  nationalId: "factory.employee.edit.idAndAddress",
  address: "factory.employee.edit.idAndAddress",
  position: "factory.employee.edit.position",
  salary: "factory.employee.edit.salary",
  socialSecurityEnabled: "factory.employee.edit.socialSecurity",
  socialSecurityAmountPeriod1: "factory.employee.edit.socialSecurity",
  socialSecurityAmountPeriod2: "factory.employee.edit.socialSecurity",
  withholdingTaxEnabled: "factory.employee.edit.withholdingTax",
  otHourlyRate: "factory.employee.edit.otHourlyRate",
  shiftStartTime: "factory.employee.edit.shiftTime",
  shiftEndTime: "factory.employee.edit.shiftTime",
  roomId: "factory.employee.edit.room",
  teamId: "factory.employee.edit.team",
  notes: "factory.employee.edit.notes",
  paymentChannel: "factory.employee.edit.paymentChannel",
  bankName: "factory.employee.edit.bankAccount",
  bankAccountNumber: "factory.employee.edit.bankAccount",
  bankAccountName: "factory.employee.edit.bankAccount",
  isActive: "factory.employee.edit.status",
};

export default function FactoryEmployeeRow({
  employee,
  rooms,
  teams,
  permissions,
  showResigned,
  paymentAgents,
}: {
  employee: FactoryEmployee;
  rooms: RoomOption[];
  teams: TeamOption[];
  permissions: Record<string, boolean>;
  showResigned: boolean;
  paymentAgents: PaymentAgentOption[];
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
  const [position, setPosition] = useState<Position>(employee.position ?? "PACKING");
  const [salary, setSalary] = useState(employee.salary != null ? String(employee.salary) : "");
  const [salaryEffectiveFrom, setSalaryEffectiveFrom] = useState(currentPayPeriodStart("half"));
  const [socialSecurityEnabled, setSocialSecurityEnabled] = useState(employee.socialSecurityEnabled);
  const [socialSecurityAmountPeriod1, setSocialSecurityAmountPeriod1] = useState(employee.socialSecurityAmountPeriod1 != null ? String(employee.socialSecurityAmountPeriod1) : "");
  const [socialSecurityAmountPeriod2, setSocialSecurityAmountPeriod2] = useState(employee.socialSecurityAmountPeriod2 != null ? String(employee.socialSecurityAmountPeriod2) : "");
  const [withholdingTaxEnabled, setWithholdingTaxEnabled] = useState(employee.withholdingTaxEnabled);
  const [otHourlyRate, setOtHourlyRate] = useState(employee.otHourlyRate != null ? String(employee.otHourlyRate) : "");
  const [shiftStartTime, setShiftStartTime] = useState(employee.shiftStartTime ?? "");
  const [shiftEndTime, setShiftEndTime] = useState(employee.shiftEndTime ?? "");
  const [roomId, setRoomId] = useState(employee.roomId ?? "");
  const [teamId, setTeamId] = useState(employee.teamId ?? "");
  const [notes, setNotes] = useState(employee.notes ?? "");
  // "AGENT:<id>" for someone paid through a transfer agent, else OWN_ACCOUNT/CASH.
  const [paymentChannel, setPaymentChannel] = useState(channelSelectValue(employee, paymentAgents));
  const [bankName, setBankName] = useState(employee.bankName ?? "");
  const [bankAccountNumber, setBankAccountNumber] = useState(employee.bankAccountNumber ?? "");
  const [bankAccountName, setBankAccountName] = useState(employee.bankAccountName ?? "");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Position (หน้าที่) only applies to Crepe Team — Candy/Office Team members
  // don't get a duty breakdown.
  const isCrepeTeam = teams.find((t) => t.id === teamId)?.name === "Crepe Team";
  const teamShift = teams.find((t) => t.id === teamId) ?? null;

  const [showEditHistory, setShowEditHistory] = useState(false);
  const [editHistory, setEditHistory] = useState<ChangeLogEntry[] | null>(null);
  const [editHistoryLoading, setEditHistoryLoading] = useState(false);

  function formatChangeValue(field: string, value: unknown): string {
    if (value === null || value === undefined) return "-";
    if (field === "roomId") return rooms.find((r) => r.id === value)?.roomNumber ?? String(value);
    if (field === "teamId") return teams.find((t) => t.id === value)?.name ?? String(value);
    if (field === "position") return positionLabel[value as Position] ?? String(value);
    if (field === "paymentChannel") return PAYMENT_CHANNEL_LABEL[value as keyof typeof PAYMENT_CHANNEL_LABEL] ?? String(value);
    if (field === "paymentAgentId") return paymentAgents.find((a) => a.id === value)?.label ?? String(value);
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
    if (canEdit("position")) body.position = isCrepeTeam ? position : null;
    if (canEdit("salary")) body.salary = salary ? Number(salary) : null;
    body.salaryEffectiveFrom = salaryEffectiveFrom;
    if (canEdit("socialSecurityEnabled")) body.socialSecurityEnabled = socialSecurityEnabled;
    if (canEdit("socialSecurityEnabled")) body.socialSecurityAmountPeriod1 = socialSecurityEnabled && socialSecurityAmountPeriod1 ? Number(socialSecurityAmountPeriod1) : null;
    if (canEdit("socialSecurityEnabled")) body.socialSecurityAmountPeriod2 = socialSecurityEnabled && socialSecurityAmountPeriod2 ? Number(socialSecurityAmountPeriod2) : null;
    if (canEdit("withholdingTaxEnabled")) body.withholdingTaxEnabled = withholdingTaxEnabled;
    if (canEdit("otHourlyRate")) body.otHourlyRate = otHourlyRate ? Number(otHourlyRate) : null;
    if (canEdit("shiftStartTime")) {
      // Empty means "follow the team", which is a real value here, not a blank.
      body.shiftStartTime = shiftStartTime || null;
      body.shiftEndTime = shiftEndTime || null;
    }
    if (canEdit("roomId")) body.roomId = roomId || null;
    if (canEdit("teamId")) body.teamId = teamId || null;
    if (canEdit("notes")) body.notes = notes || null;
    if (canEdit("paymentChannel")) Object.assign(body, parseChannelSelectValue(paymentChannel));
    if (canEdit("bankName")) body.bankName = bankName || null;
    if (canEdit("bankAccountNumber")) body.bankAccountNumber = bankAccountNumber || null;
    if (canEdit("bankAccountName")) body.bankAccountName = bankAccountName || null;

    const res = await fetch(`/api/factory/employees/${employee.id}`, {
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
      const res = await fetch(`/api/factory/employees/${employee.id}/history`);
      const data = await res.json();
      setEditHistory(res.ok ? data.history : []);
      setEditHistoryLoading(false);
    }
  }

  async function handleResign() {
    if (!confirm(`ยืนยันลบ "${employee.name}" ออกจากรายชื่อพนักงานโรงงาน?`)) return;
    setStatusLoading(true);
    await fetch(`/api/factory/employees/${employee.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: false }),
    });
    setStatusLoading(false);
    router.refresh();
  }

  async function handleRestore() {
    setStatusLoading(true);
    await fetch(`/api/factory/employees/${employee.id}`, {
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
        <td className="px-4 py-2 font-bold text-gray-800">
          {employee.name}
          {employee.withholdingTaxEnabled && (
            <span className="ml-1 rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-bold text-purple-700">Freelance</span>
          )}
        </td>
        <td className="px-4 py-2">
          {employee.position ? (
            <span className="rounded-full bg-blue-100 px-2 py-1 text-xs font-medium text-blue-700">{positionLabel[employee.position]}</span>
          ) : (
            <span className="text-gray-300">-</span>
          )}
        </td>
        <td className="px-4 py-2">
          {employee.team ? (
            <span className={`rounded-full px-2 py-1 text-xs font-medium ${teamBadgeClass(employee.team.name)}`}>{employee.team.name}</span>
          ) : (
            <span className="text-gray-300">-</span>
          )}
        </td>
        <td className="px-4 py-2 text-gray-500">{employee.room ? employee.room.roomNumber : "ยังไม่ระบุ"}</td>
        <td className="px-4 py-2 text-gray-500">{employee.salary != null ? `${Number(employee.salary).toLocaleString()}/ด.` : "-"}</td>
        <td className="px-4 py-2 text-gray-500">{employee.otHourlyRate != null ? `${Number(employee.otHourlyRate).toLocaleString()}/ชม.` : "-"}</td>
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
          <td colSpan={7} className="px-4 py-3 text-xs text-gray-600">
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
          <td colSpan={7} className="px-4 py-3">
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
              {canEdit("teamId") && (
                <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                  <option value="">ยังไม่ระบุทีม</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}
              {canEdit("position") && isCrepeTeam && (
                <select value={position} onChange={(e) => setPosition(e.target.value as Position)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                  {Object.entries(positionLabel).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
              {canEdit("roomId") && (
                <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                  <option value="">ยังไม่ระบุห้อง</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.roomNumber} ({r.location === "INSIDE_FACTORY" ? "ในโรงงาน" : "นอกโรงงาน"})
                    </option>
                  ))}
                </select>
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
                <EffectiveFromSelect kind="half" value={salaryEffectiveFrom} onChange={setSalaryEffectiveFrom} />
              )}
              {canEdit("otHourlyRate") && (
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="อัตรา OT/ชั่วโมง (บาท)"
                  value={otHourlyRate}
                  onChange={(e) => setOtHourlyRate(e.target.value)}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              )}
              {canEdit("shiftStartTime") && (
                <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
                  <span className="text-xs font-bold text-gray-500">
                    เวลากะเฉพาะคนนี้ (เว้นว่าง = ใช้เวลาของทีม {teams.find((t) => t.id === teamId)?.name ?? "-"}
                    {teamShift ? ` ${teamShift.startTime}-${teamShift.endTime}` : ""})
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-gray-500">เข้า</label>
                    <input
                      type="time"
                      value={shiftStartTime}
                      onChange={(e) => setShiftStartTime(e.target.value)}
                      className="rounded border border-gray-300 px-2 py-1 text-xs"
                    />
                    <label className="text-xs text-gray-500">ออก</label>
                    <input
                      type="time"
                      value={shiftEndTime}
                      onChange={(e) => setShiftEndTime(e.target.value)}
                      className="rounded border border-gray-300 px-2 py-1 text-xs"
                    />
                    {shiftStartTime && shiftEndTime && shiftEndTime <= shiftStartTime && (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                        ข้ามคืน
                      </span>
                    )}
                  </div>
                </div>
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
              {canEdit("socialSecurityEnabled") && (
                <label className="flex items-center gap-2 text-sm text-gray-600">
                  <input type="checkbox" checked={socialSecurityEnabled} onChange={(e) => setSocialSecurityEnabled(e.target.checked)} />
                  <span>
                    หักประกันสังคม (ผู้ประกันตน)
                    <span className="block text-[11px] font-normal text-emerald-700">ตั้งแต่ ต.ค. 69: ระบบคิดให้อัตโนมัติ 5% ของค่าจ้างที่ได้รับจริง (เงินเดือน + ค่าทำงานวันหยุด − ขาด/ลา/สาย) สูงสุด 875/เดือน — แบ่งหัก 2 งวด</span>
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
