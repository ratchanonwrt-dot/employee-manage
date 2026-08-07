"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ToggleActiveButton from "@/components/ToggleActiveButton";
import { hasPermission } from "@/lib/rolePermissions";
import { teamTextClass } from "@/lib/teamColors";

type Location = "INSIDE_FACTORY" | "OUTSIDE_FACTORY";

interface Room {
  id: string;
  roomNumber: string;
  location: Location;
  capacity: number | null;
  notes: string | null;
  isActive: boolean;
  occupants: { id: string; name: string; team: { name: string } | null }[];
  headOccupant: { id: string; name: string } | null;
}

const COMPANY_UTILITY_ALLOWANCE = 500;

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

// Field -> permission key, mirrors src/lib/permissions.ts FACTORY_ROOM_FIELD_PERMISSION
const FIELD_PERMISSION: Record<string, string> = {
  roomNumber: "factory.room.edit.roomNumber",
  location: "factory.room.edit.location",
  capacity: "factory.room.edit.capacity",
  notes: "factory.room.edit.notes",
  isActive: "factory.room.edit.status",
  headOccupantId: "factory.room.edit.head",
};

export default function FactoryRoomRow({
  room,
  permissions,
  canAssign,
  unassignedEmployees,
}: {
  room: Room;
  permissions: Record<string, boolean>;
  canAssign: boolean;
  unassignedEmployees: { id: string; name: string }[];
}) {
  const router = useRouter();
  const canEdit = (field: string) => hasPermission(permissions, FIELD_PERMISSION[field]);
  const canEditAnyField = canEdit("roomNumber") || canEdit("location") || canEdit("capacity") || canEdit("notes");
  const canEditBill = hasPermission(permissions, "factory.room.utilityBill.edit");
  const canEditHead = canEdit("headOccupantId");

  const [addEmployeeId, setAddEmployeeId] = useState("");
  const [addLoading, setAddLoading] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [headSaving, setHeadSaving] = useState(false);
  const isFull = room.capacity != null && room.occupants.length >= room.capacity;

  async function handleAddOccupant() {
    if (!addEmployeeId) return;
    setAddLoading(true);
    setAddError(null);
    const res = await fetch(`/api/factory/rooms/${room.id}/occupants`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeId: addEmployeeId }),
    });
    const data = await res.json();
    setAddLoading(false);
    if (!res.ok) {
      setAddError(data.error ?? "เพิ่มไม่สำเร็จ");
      return;
    }
    setAddEmployeeId("");
    router.refresh();
  }

  async function handleRemoveOccupant(employeeId: string) {
    if (!confirm("ย้ายคนนี้ออกจากห้องนี้?")) return;
    await fetch(`/api/factory/rooms/${room.id}/occupants/${employeeId}`, { method: "DELETE" });
    router.refresh();
  }

  async function handleSetHead(employeeId: string) {
    setHeadSaving(true);
    await fetch(`/api/factory/rooms/${room.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ headOccupantId: employeeId || null }),
    });
    setHeadSaving(false);
    router.refresh();
  }

  const [editing, setEditing] = useState(false);
  const [roomNumber, setRoomNumber] = useState(room.roomNumber);
  const [location, setLocation] = useState<Location>(room.location);
  const [capacity, setCapacity] = useState(room.capacity != null ? String(room.capacity) : "");
  const [notes, setNotes] = useState(room.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [month, setMonth] = useState(currentMonth());
  const [bill, setBill] = useState("");
  const [billLoading, setBillLoading] = useState(false);
  const [billSaving, setBillSaving] = useState(false);
  const [billError, setBillError] = useState<string | null>(null);

  useEffect(() => {
    if (room.location !== "OUTSIDE_FACTORY") return;
    setBillLoading(true);
    fetch(`/api/factory/rooms/${room.id}/utility-bill`)
      .then((r) => r.json())
      .then((data) => {
        const match = (data.bills ?? []).find((b: { month: string; totalBill: number }) => b.month === month);
        setBill(match ? String(match.totalBill) : "");
      })
      .finally(() => setBillLoading(false));
  }, [room.id, room.location, month]);

  async function handleSave() {
    setLoading(true);
    setError(null);
    const body: Record<string, unknown> = {};
    if (canEdit("roomNumber")) body.roomNumber = roomNumber;
    if (canEdit("location")) body.location = location;
    if (canEdit("capacity")) body.capacity = capacity ? Number(capacity) : null;
    if (canEdit("notes")) body.notes = notes || null;

    const res = await fetch(`/api/factory/rooms/${room.id}`, {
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

  async function handleSaveBill() {
    setBillSaving(true);
    setBillError(null);
    const res = await fetch(`/api/factory/rooms/${room.id}/utility-bill`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ month, totalBill: bill ? Number(bill) : 0 }),
    });
    const data = await res.json();
    setBillSaving(false);
    if (!res.ok) {
      setBillError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    router.refresh();
  }

  const occupantCount = room.occupants.length;
  const vacancy = room.capacity != null ? room.capacity - occupantCount : null;
  const billNum = bill ? Number(bill) : 0;
  const splitPerPerson = occupantCount > 0 ? Math.max(0, billNum - COMPANY_UTILITY_ALLOWANCE) / occupantCount : 0;

  const hasVacancy = vacancy != null && vacancy > 0;

  return (
    <div className={`rounded-2xl border-2 p-4 shadow-sm ${hasVacancy ? "border-green-300 bg-green-50" : "border-gray-200 bg-white"}`}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="font-mono text-lg font-extrabold text-brand-700">{room.roomNumber}</span>
        {vacancy != null && (
          <span className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${hasVacancy ? "bg-green-500 text-white" : "bg-gray-100 text-gray-500"}`}>
            {hasVacancy ? `🟢 ว่าง ${vacancy} ที่` : "เต็ม"}
          </span>
        )}
        <ToggleActiveButton endpoint={`/api/factory/rooms/${room.id}`} isActive={room.isActive} />
        {canEditAnyField && (
          <button onClick={() => setEditing((v) => !v)} className="ml-auto rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
            {editing ? "ยกเลิก" : "แก้ไข"}
          </button>
        )}
      </div>

      <div className="mb-2 rounded-lg border border-gray-100 bg-white/70 p-2">
        <p className="mb-1 text-xs font-bold text-gray-500">
          ผู้พัก ({occupantCount}
          {room.capacity != null ? `/${room.capacity}` : ""})
        </p>
        {room.occupants.length === 0 ? (
          <p className="text-sm text-gray-400">— ว่าง —</p>
        ) : (
          <ul className="mb-1 space-y-1">
            {room.occupants.map((o) => (
              <li key={o.id} className="flex items-center gap-2 rounded bg-white px-2 py-1 text-sm">
                {room.headOccupant?.id === o.id && <span title="หัวหน้าห้อง">👑</span>}
                <span className="font-medium text-gray-700">
                  {o.name}
                  {o.team && <span className={`font-normal ${teamTextClass(o.team.name)}`}> ({o.team.name})</span>}
                </span>
                {canAssign && (
                  <button onClick={() => handleRemoveOccupant(o.id)} className="ml-auto rounded-full bg-red-50 px-2 py-0.5 text-xs font-bold text-red-600 hover:bg-red-100">
                    ย้ายออก
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {canEditHead && room.occupants.length > 0 && (
          <div className="mb-1 flex items-center gap-2">
            <span className="text-xs font-bold text-amber-700">👑 หัวหน้าห้อง:</span>
            <select
              value={room.headOccupant?.id ?? ""}
              onChange={(e) => handleSetHead(e.target.value)}
              disabled={headSaving}
              className="rounded border border-gray-300 px-2 py-1 text-xs"
            >
              <option value="">— ยังไม่กำหนด —</option>
              {room.occupants.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <span className="text-xs text-gray-400">(ใช้เรียกเก็บถ้าค่าไฟเกิน)</span>
          </div>
        )}

        {canAssign && (
          <div className="flex flex-wrap items-center gap-2">
            {isFull ? (
              <span className="text-xs font-bold text-gray-400">ห้องเต็มแล้ว</span>
            ) : (
              <>
                <select value={addEmployeeId} onChange={(e) => setAddEmployeeId(e.target.value)} className="rounded border border-gray-300 px-2 py-1 text-xs">
                  <option value="">— เลือกพนักงานโรงงาน —</option>
                  {unassignedEmployees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={handleAddOccupant}
                  disabled={!addEmployeeId || addLoading}
                  className="rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-white disabled:opacity-50"
                >
                  {addLoading ? "..." : "+ เพิ่มเข้าห้อง"}
                </button>
              </>
            )}
            {addError && <span className="text-xs font-bold text-red-600">{addError}</span>}
          </div>
        )}
      </div>
      {room.notes && <p className="mb-2 text-xs text-gray-400">หมายเหตุ: {room.notes}</p>}

      {editing && (
        <div className="mb-3 grid grid-cols-2 gap-2 rounded-lg border border-gray-100 bg-gray-50 p-3 md:grid-cols-4">
          {canEdit("roomNumber") && (
            <input value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} placeholder="เลขห้อง" className="rounded border border-gray-300 px-2 py-1 text-sm" />
          )}
          {canEdit("location") && (
            <select value={location} onChange={(e) => setLocation(e.target.value as Location)} className="rounded border border-gray-300 px-2 py-1 text-sm">
              <option value="OUTSIDE_FACTORY">นอกโรงงาน</option>
              <option value="INSIDE_FACTORY">ในโรงงาน</option>
            </select>
          )}
          {canEdit("capacity") && (
            <input type="number" min={0} value={capacity} onChange={(e) => setCapacity(e.target.value)} placeholder="ความจุ" className="rounded border border-gray-300 px-2 py-1 text-sm" />
          )}
          {canEdit("notes") && <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="หมายเหตุ" className="rounded border border-gray-300 px-2 py-1 text-sm" />}
          <button onClick={handleSave} disabled={loading} className="rounded-full bg-brand-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50">
            {loading ? "..." : "บันทึก"}
          </button>
          {error && <p className="col-span-full text-xs text-red-600">{error}</p>}
        </div>
      )}

      {room.location === "OUTSIDE_FACTORY" && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-amber-800">ค่าน้ำค่าไฟ เดือน</span>
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded border border-gray-300 px-2 py-1 text-xs" />
          </div>
          {billLoading ? (
            <p className="text-xs text-gray-400">กำลังโหลด...</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {canEditBill ? (
                <>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="ยอดบิลจริง (บาท)"
                    value={bill}
                    onChange={(e) => setBill(e.target.value)}
                    className="w-32 rounded border border-gray-300 px-2 py-1 text-xs"
                  />
                  <button onClick={handleSaveBill} disabled={billSaving} className="rounded-full bg-brand-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50">
                    {billSaving ? "..." : "บันทึกบิล"}
                  </button>
                </>
              ) : (
                <span className="text-xs text-gray-600">ยอดบิล: {bill ? `${billNum.toLocaleString()} บาท` : "ยังไม่ได้กรอก"}</span>
              )}
              <span className="text-xs text-gray-600">
                บริษัทออก {COMPANY_UTILITY_ALLOWANCE} บาท ส่วนเกินหาร {occupantCount} คน ={" "}
                <span className="font-bold text-amber-800">{splitPerPerson.toLocaleString(undefined, { maximumFractionDigits: 2 })} บาท/คน</span>
              </span>
              {billError && <p className="w-full text-xs text-red-600">{billError}</p>}
            </div>
          )}
        </div>
      )}
      {room.location === "INSIDE_FACTORY" && <p className="text-xs text-gray-400">ในโรงงาน — บริษัทออกค่าไฟให้ทั้งหมด ไม่มีการหารกับพนักงาน</p>}
    </div>
  );
}
