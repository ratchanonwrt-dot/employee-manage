"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ToggleActiveButton from "@/components/ToggleActiveButton";
import { hasPermission } from "@/lib/rolePermissions";

interface Branch {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  canRotate: boolean;
  transportPerTrip: number | null;
  monRequired: number;
  tueRequired: number;
  wedRequired: number;
  thuRequired: number;
  friRequired: number;
  satRequired: number;
  sunRequired: number;
  notes: string | null;
  // Selfie check-in: the OTP that pairs a shop's tablet goes to this phone, and
  // the shift window is what decides whether an arrival counts as "สาย".
  phone: string | null;
  /** The account this shop signs into IMS/CRM with — what staff type to pair a
   * check-in device. */
  checkInLoginId: string | null;
  openTime: string;
  closeTime: string;
  halfDayStartTime: string;
  /** PT full-day start time, when it differs from openTime — null = same as
   * everyone else. */
  ptOpenTime: string | null;
  checkInEnabled: boolean;
}

const DAY_FIELDS = [
  ["monRequired", "จ", "branch.edit.headcountMon"],
  ["tueRequired", "อ", "branch.edit.headcountTue"],
  ["wedRequired", "พ", "branch.edit.headcountWed"],
  ["thuRequired", "พฤ", "branch.edit.headcountThu"],
  ["friRequired", "ศ", "branch.edit.headcountFri"],
  ["satRequired", "ส", "branch.edit.headcountSat"],
  ["sunRequired", "อา", "branch.edit.headcountSun"],
] as const;

export default function BranchRow({ branch, permissions }: { branch: Branch; permissions: Record<string, boolean> }) {
  const router = useRouter();
  const canEdit = (key: string) => hasPermission(permissions, key);
  const canEditAnyField =
    DAY_FIELDS.some(([, , key]) => canEdit(key)) ||
    canEdit("branch.edit.canRotate") ||
    canEdit("branch.edit.transportPerTrip") ||
    canEdit("branch.edit.notes") ||
    canEdit("branch.edit.phone") ||
    canEdit("branch.edit.checkInTimes");
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState({
    monRequired: branch.monRequired,
    tueRequired: branch.tueRequired,
    wedRequired: branch.wedRequired,
    thuRequired: branch.thuRequired,
    friRequired: branch.friRequired,
    satRequired: branch.satRequired,
    sunRequired: branch.sunRequired,
  });
  const [canRotate, setCanRotate] = useState(branch.canRotate);
  const [transportPerTrip, setTransportPerTrip] = useState(branch.transportPerTrip != null ? String(branch.transportPerTrip) : "");
  const [notes, setNotes] = useState(branch.notes ?? "");
  const [phone, setPhone] = useState(branch.phone ?? "");
  const [checkInLoginId, setCheckInLoginId] = useState(branch.checkInLoginId ?? "");
  const [openTime, setOpenTime] = useState(branch.openTime);
  const [closeTime, setCloseTime] = useState(branch.closeTime);
  const [halfDayStartTime, setHalfDayStartTime] = useState(branch.halfDayStartTime);
  const [ptOpenTime, setPtOpenTime] = useState(branch.ptOpenTime ?? "");
  const [checkInEnabled, setCheckInEnabled] = useState(branch.checkInEnabled);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setLoading(true);
    setError(null);
    const body: Record<string, unknown> = {};
    for (const [field, , key] of DAY_FIELDS) {
      if (canEdit(key)) body[field] = values[field];
    }
    if (canEdit("branch.edit.canRotate")) body.canRotate = canRotate;
    if (canEdit("branch.edit.transportPerTrip")) body.transportPerTrip = transportPerTrip ? Number(transportPerTrip) : null;
    if (canEdit("branch.edit.notes")) body.notes = notes || null;
    if (canEdit("branch.edit.phone")) body.phone = phone.trim();
    if (canEdit("branch.edit.checkInTimes")) {
      body.checkInLoginId = checkInLoginId.trim() || null;
      body.openTime = openTime;
      body.closeTime = closeTime;
      body.halfDayStartTime = halfDayStartTime;
      body.ptOpenTime = ptOpenTime || null;
      body.checkInEnabled = checkInEnabled;
    }

    const res = await fetch(`/api/branches/${branch.id}`, {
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

  return (
    <tr className="border-t border-gray-100 hover:bg-gray-50">
      <td className="px-3 py-2 font-mono font-bold text-brand-700">{branch.code}</td>
      <td className="px-3 py-2 font-bold text-gray-800">
        {branch.name}
        {editing && canEdit("branch.edit.notes") ? (
          <input
            placeholder="หมายเหตุ เช่น บางวันเติมพนักงานกะครึ่งวัน"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="mt-1 w-48 rounded border border-gray-300 px-1.5 py-1 text-xs font-normal"
          />
        ) : (
          branch.notes && <p className="mt-0.5 text-xs font-normal italic text-gray-400">{branch.notes}</p>
        )}
      </td>
      {DAY_FIELDS.map(([field, , key]) =>
        editing && canEdit(key) ? (
          <td key={field} className="px-1 py-2">
            <input
              type="number"
              min={0}
              max={99}
              value={values[field]}
              onChange={(e) => setValues((v) => ({ ...v, [field]: Number(e.target.value) }))}
              className="w-12 rounded border border-gray-300 px-1 py-1 text-center text-sm"
            />
          </td>
        ) : (
          <td key={field} className="px-3 py-2 text-center">
            <span className={`font-extrabold ${branch[field] === 0 ? "text-gray-300" : branch[field] >= 2 ? "text-brand-700" : "text-gray-600"}`}>
              {branch[field]}
            </span>
          </td>
        )
      )}
      <td className="px-3 py-2 text-center">
        {editing && canEdit("branch.edit.canRotate") ? (
          <input type="checkbox" checked={canRotate} onChange={(e) => setCanRotate(e.target.checked)} />
        ) : branch.canRotate ? (
          <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">ได้</span>
        ) : (
          <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-500">ตายตัว</span>
        )}
      </td>
      <td className="px-3 py-2 text-center">
        {editing && canEdit("branch.edit.transportPerTrip") ? (
          <input
            type="number"
            min={0}
            step="0.01"
            value={transportPerTrip}
            onChange={(e) => setTransportPerTrip(e.target.value)}
            className="w-20 rounded border border-gray-300 px-1 py-1 text-center text-sm"
          />
        ) : (
          <span className="text-gray-500">{branch.transportPerTrip != null ? Number(branch.transportPerTrip).toLocaleString() : "-"}</span>
        )}
      </td>
      <td className="px-3 py-2 text-center">
        {editing && (canEdit("branch.edit.phone") || canEdit("branch.edit.checkInTimes")) ? (
          <div className="flex flex-col items-center gap-1">
            {canEdit("branch.edit.phone") && (
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="เบอร์โทรร้าน"
                className="w-32 rounded border border-gray-300 px-1.5 py-1 text-center text-xs"
              />
            )}
            {canEdit("branch.edit.checkInTimes") && (
              <>
                <input
                  value={checkInLoginId}
                  onChange={(e) => setCheckInLoginId(e.target.value)}
                  placeholder="ไอดีล็อกอิน IMS ของสาขา"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-56 rounded border border-gray-300 px-1.5 py-1 text-center text-xs"
                />
                <div className="flex items-center gap-1">
                  <input
                    type="time"
                    value={openTime}
                    onChange={(e) => setOpenTime(e.target.value)}
                    className="w-24 rounded border border-gray-300 px-1 py-1 text-xs"
                  />
                  <span className="text-xs text-gray-400">-</span>
                  <input
                    type="time"
                    value={closeTime}
                    onChange={(e) => setCloseTime(e.target.value)}
                    className="w-24 rounded border border-gray-300 px-1 py-1 text-xs"
                  />
                </div>
                <label className="flex items-center gap-1 text-[11px] text-gray-500" title="เวลาเข้ากะครึ่งวันของ Part-time">
                  ครึ่งวันเข้า
                  <input
                    type="time"
                    value={halfDayStartTime}
                    onChange={(e) => setHalfDayStartTime(e.target.value)}
                    className="w-24 rounded border border-gray-300 px-1 py-1 text-xs"
                  />
                </label>
                <label
                  className="flex items-center gap-1 text-[11px] text-gray-500"
                  title="เวลาเข้าเต็มวันของ PT ที่สาขานี้ ถ้าต่างจากเวลาเปิดร้าน — เว้นว่างไว้ถ้าเข้าเวลาเดียวกับคนอื่น"
                >
                  PT เข้า (ถ้าต่าง)
                  <input
                    type="time"
                    value={ptOpenTime}
                    onChange={(e) => setPtOpenTime(e.target.value)}
                    className="w-24 rounded border border-gray-300 px-1 py-1 text-xs"
                  />
                  {ptOpenTime && (
                    <button type="button" onClick={() => setPtOpenTime("")} className="text-gray-400 hover:text-gray-600">
                      ✕
                    </button>
                  )}
                </label>
                <label className="flex items-center gap-1 text-[11px] text-gray-500">
                  <input type="checkbox" checked={checkInEnabled} onChange={(e) => setCheckInEnabled(e.target.checked)} />
                  เปิดให้เช็คอิน
                </label>
              </>
            )}
          </div>
        ) : (
          <div className="text-xs">
            {branch.checkInLoginId ? (
              <p className="break-all font-medium text-gray-700">{branch.checkInLoginId}</p>
            ) : (
              <p className="font-bold text-amber-600" title="ยังไม่มีไอดีล็อกอิน พนักงานต้องใช้รหัสสาขาแทน">
                ยังไม่มีไอดีล็อกอิน
              </p>
            )}
            {branch.phone ? (
              <span className="text-gray-600">{branch.phone}</span>
            ) : (
              <span className="font-bold text-amber-600" title="ต้องมีเบอร์ร้านก่อน เครื่องเช็คอินถึงจะจับคู่กับสาขานี้ได้">
                ยังไม่มีเบอร์ร้าน
              </span>
            )}
            <p className="text-gray-400">
              {branch.openTime}-{branch.closeTime}
            </p>
            {branch.ptOpenTime && <p className="text-gray-400">PT เข้า {branch.ptOpenTime}</p>}
            {!branch.checkInEnabled && <p className="text-gray-400">(ปิดเช็คอิน)</p>}
          </div>
        )}
      </td>
      <td className="px-3 py-2">
        {canEdit("branch.edit.status") ? (
          <ToggleActiveButton endpoint={`/api/branches/${branch.id}`} isActive={branch.isActive} />
        ) : branch.isActive ? (
          <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">เปิดใช้งาน</span>
        ) : (
          <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-500">ปิดใช้งาน</span>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2">
        {canEditAnyField &&
          (editing ? (
            <>
              <button onClick={handleSave} disabled={loading} className="rounded-full bg-brand-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50">
                {loading ? "..." : "บันทึก"}
              </button>
              <button onClick={() => setEditing(false)} className="ml-1 rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600">
                ยกเลิก
              </button>
            </>
          ) : (
            <button onClick={() => setEditing(true)} className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
              แก้ไข
            </button>
          ))}
        {error && <p className="text-xs text-red-600">{error}</p>}
      </td>
    </tr>
  );
}
