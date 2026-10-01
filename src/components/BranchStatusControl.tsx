"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import DateInput from "@/components/DateInput";
import { formatDate } from "@/lib/dateFormat";

/** "YYYY-MM-DD" of today in Bangkok — closing/opening dates default to today. */
function bangkokTodayKey(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

type Mode = null | "close" | "open";

/** Branch lifecycle in one cell:
 *  - กำลังจะเปิด: added before the shop opens — HR picks the opening day; until
 *    then it can be prepared (staff, roster) but takes no check-ins.
 *  - เปิดอยู่ → ปิดสาขา: HR picks the first closed day; a future date schedules it.
 *  - ปิดแล้ว → เปิดอีกครั้ง.
 * The close warning lists who still calls this branch home, since closing a
 * shop doesn't move its staff anywhere by itself. */
export default function BranchStatusControl({
  branchId,
  branchName,
  isActive,
  closedFrom,
  opensFrom,
  homeStaffNames,
  weeklyShiftCount,
  canEdit,
}: {
  branchId: string;
  branchName: string;
  isActive: boolean;
  closedFrom: string | null;
  opensFrom: string | null;
  homeStaffNames: string[];
  weeklyShiftCount: number;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  // Mirrors the server answer immediately so the badge flips without waiting for the page refresh.
  const [state, setState] = useState({ isActive, closedFrom, opensFrom });
  const [mode, setMode] = useState<Mode>(null);
  const [date, setDate] = useState(bangkokTodayKey());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(body: { closedFrom?: string | null; opensFrom?: string | null }) {
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/branches/${branchId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    const b = data.branch;
    setState({
      isActive: b.isActive,
      closedFrom: b.closedFrom ? String(b.closedFrom).slice(0, 10) : null,
      opensFrom: b.opensFrom ? String(b.opensFrom).slice(0, 10) : null,
    });
    setMode(null);
    startRefresh(() => router.refresh());
  }

  function openPicker(next: Mode, initial: string) {
    setDate(initial);
    setError(null);
    setMode(next);
  }

  const busy = saving || refreshing;
  const today = bangkokTodayKey();
  const upcoming = state.isActive && state.opensFrom != null && state.opensFrom > today;
  const closingScheduled = state.isActive && state.closedFrom != null;

  const btn = "rounded-lg border bg-white px-3 py-1.5 text-xs font-bold disabled:opacity-50";

  return (
    <div className="min-w-[10rem] space-y-1.5">
      {!state.isActive ? (
        <span className="inline-block rounded-full bg-gray-200 px-2.5 py-1 text-xs font-bold text-gray-600">
          ปิดแล้ว{state.closedFrom ? ` ตั้งแต่ ${formatDate(state.closedFrom)}` : ""}
        </span>
      ) : upcoming ? (
        <span className="inline-block rounded-full bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-800">
          🚧 กำลังจะเปิด {formatDate(state.opensFrom)}
        </span>
      ) : closingScheduled ? (
        <span className="inline-block rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
          จะปิด {formatDate(state.closedFrom)}
        </span>
      ) : (
        <span className="inline-block rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-700">เปิดอยู่</span>
      )}

      {canEdit && mode === null && (
        <div className="flex flex-wrap gap-1.5">
          {!state.isActive ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => confirm(`เปิดสาขา ${branchName} อีกครั้ง?`) && save({ closedFrom: null })}
              className={`${btn} border-green-300 text-green-700 hover:bg-green-50`}
            >
              {busy ? "..." : "เปิดอีกครั้ง"}
            </button>
          ) : upcoming ? (
            <>
              <button type="button" disabled={busy} onClick={() => openPicker("open", state.opensFrom!)} className={`${btn} border-sky-300 text-sky-800 hover:bg-sky-50`}>
                เปลี่ยนวันเปิด
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => confirm(`สาขา ${branchName} เปิดแล้ววันนี้?`) && save({ opensFrom: null })}
                className={`${btn} border-green-300 text-green-700 hover:bg-green-50`}
              >
                {busy ? "..." : "เปิดแล้ว"}
              </button>
            </>
          ) : closingScheduled ? (
            <button type="button" disabled={busy} onClick={() => save({ closedFrom: null })} className={`${btn} border-gray-300 text-gray-700 hover:bg-gray-50`}>
              {busy ? "..." : "ยกเลิกการปิด"}
            </button>
          ) : (
            <>
              <button type="button" disabled={busy} onClick={() => openPicker("close", today)} className={`${btn} border-red-200 text-red-600 hover:bg-red-50`}>
                ปิดสาขา
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => openPicker("open", new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10))}
                className={`${btn} border-sky-200 text-sky-700 hover:bg-sky-50`}
                title="สาขาที่ใส่ไว้ล่วงหน้าแต่ยังไม่เปิด"
              >
                กำลังจะเปิด
              </button>
            </>
          )}
        </div>
      )}

      {mode === "open" && (
        <div className="w-64 space-y-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs">
          <label className="block font-bold text-gray-800">
            สาขาจะเปิดวันที่
            <span className="mt-1 block">
              <DateInput value={date} onChange={setDate} min={today} className="rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm font-normal" />
            </span>
          </label>
          <p className="text-gray-600">ก่อนวันเปิด: จัดพนักงาน/ตารางเวรล่วงหน้าได้ แต่ยังเช็คอินและลงเวรรายวันไม่ได้ และไม่นับว่าขาดคน</p>
          <div className="flex gap-2">
            <button type="button" disabled={busy || !date} onClick={() => save({ opensFrom: date })} className="rounded-lg bg-sky-600 px-3 py-1.5 font-bold text-white disabled:opacity-50">
              {busy ? "กำลังบันทึก..." : "บันทึกวันเปิด"}
            </button>
            <button type="button" onClick={() => setMode(null)} className="rounded-lg bg-white px-3 py-1.5 font-bold text-gray-600 ring-1 ring-gray-200">
              ยกเลิก
            </button>
          </div>
        </div>
      )}

      {mode === "close" && (
        <div className="w-64 space-y-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs">
          <label className="block font-bold text-gray-800">
            ปิดตั้งแต่วันที่
            <span className="mt-1 block">
              <DateInput value={date} onChange={setDate} className="rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm font-normal" />
            </span>
          </label>
          <p className="text-gray-600">
            {date > today ? "สาขายังใช้งานได้ถึงวันก่อนหน้า แล้วระบบจะปิดให้อัตโนมัติ" : "ปิดทันที — สาขาจะหายจากตารางเวรและเครื่องเช็คอิน"}
          </p>
          {(homeStaffNames.length > 0 || weeklyShiftCount > 0) && (
            <div className="rounded-lg bg-white p-2 text-amber-800 ring-1 ring-amber-200">
              {homeStaffNames.length > 0 && (
                <p>
                  <b>ยังมีพนักงานประจำสาขานี้ {homeStaffNames.length} คน</b> — ย้ายสาขาให้ด้วย: {homeStaffNames.join(", ")}
                </p>
              )}
              {weeklyShiftCount > 0 && <p className="mt-1">มีเวรประจำสัปดาห์ลงที่สาขานี้ {weeklyShiftCount} วัน/สัปดาห์</p>}
            </div>
          )}
          <div className="flex gap-2">
            <button type="button" disabled={busy || !date} onClick={() => save({ closedFrom: date })} className="rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white disabled:opacity-50">
              {busy ? "กำลังบันทึก..." : "ยืนยันปิดสาขา"}
            </button>
            <button type="button" onClick={() => setMode(null)} className="rounded-lg bg-white px-3 py-1.5 font-bold text-gray-600 ring-1 ring-gray-200">
              ยกเลิก
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-xs font-bold text-red-600">{error}</p>}
    </div>
  );
}
