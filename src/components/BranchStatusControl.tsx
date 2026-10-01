"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/** "YYYY-MM-DD" of today in Bangkok — the closing date defaults to today. */
function bangkokTodayKey(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function thaiDateLabel(key: string): string {
  return new Date(`${key}T00:00:00.000Z`).toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
}

/** Open / close a branch with a closing date ("ปิดตั้งแต่วันไหน"). A future
 * date schedules the close — the branch keeps working until that day. The
 * warning lists who still calls this branch home, since closing a shop
 * doesn't move its staff anywhere by itself. */
export default function BranchStatusControl({
  branchId,
  branchName,
  isActive,
  closedFrom,
  homeStaffNames,
  weeklyShiftCount,
  canEdit,
}: {
  branchId: string;
  branchName: string;
  isActive: boolean;
  closedFrom: string | null;
  homeStaffNames: string[];
  weeklyShiftCount: number;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  // Mirrors the server answer immediately so the badge flips without waiting for the page refresh.
  const [state, setState] = useState({ isActive, closedFrom });
  const [picking, setPicking] = useState(false);
  const [date, setDate] = useState(bangkokTodayKey());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(nextClosedFrom: string | null) {
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/branches/${branchId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ closedFrom: nextClosedFrom }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setState({ isActive: data.branch.isActive, closedFrom: data.branch.closedFrom ? String(data.branch.closedFrom).slice(0, 10) : null });
    setPicking(false);
    startRefresh(() => router.refresh());
  }

  const busy = saving || refreshing;
  const scheduled = state.isActive && state.closedFrom;

  return (
    <div className="min-w-[9rem] space-y-1.5">
      {!state.isActive ? (
        <span className="inline-block rounded-full bg-gray-200 px-2.5 py-1 text-xs font-bold text-gray-600">
          ปิดแล้ว{state.closedFrom ? ` ตั้งแต่ ${thaiDateLabel(state.closedFrom)}` : ""}
        </span>
      ) : scheduled ? (
        <span className="inline-block rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
          จะปิด {thaiDateLabel(state.closedFrom!)}
        </span>
      ) : (
        <span className="inline-block rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-700">เปิดอยู่</span>
      )}

      {canEdit && !picking && (
        <div>
          {!state.isActive ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => confirm(`เปิดสาขา ${branchName} อีกครั้ง?`) && save(null)}
              className="rounded-lg border border-green-300 bg-white px-3 py-1.5 text-xs font-bold text-green-700 hover:bg-green-50 disabled:opacity-50"
            >
              {busy ? "..." : "เปิดอีกครั้ง"}
            </button>
          ) : scheduled ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => save(null)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {busy ? "..." : "ยกเลิกการปิด"}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setPicking(true)}
              className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              ปิดสาขา
            </button>
          )}
        </div>
      )}

      {picking && (
        <div className="w-64 space-y-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs">
          <label className="block font-bold text-gray-800">
            ปิดตั้งแต่วันที่
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm font-normal"
            />
          </label>
          <p className="text-gray-600">
            {date > bangkokTodayKey()
              ? "สาขายังใช้งานได้ถึงวันก่อนหน้า แล้วระบบจะปิดให้อัตโนมัติ"
              : "ปิดทันที — สาขาจะหายจากตารางเวรและเครื่องเช็คอิน"}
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
            <button
              type="button"
              disabled={busy || !date}
              onClick={() => save(date)}
              className="rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white disabled:opacity-50"
            >
              {busy ? "กำลังบันทึก..." : "ยืนยันปิดสาขา"}
            </button>
            <button type="button" onClick={() => setPicking(false)} className="rounded-lg bg-white px-3 py-1.5 font-bold text-gray-600 ring-1 ring-gray-200">
              ยกเลิก
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-xs font-bold text-red-600">{error}</p>}
    </div>
  );
}
