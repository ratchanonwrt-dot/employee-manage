"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";

type ShiftStatus = "WORKING" | "OFF" | "AVAILABLE" | "NOT_SCHEDULED";
type ShiftLength = "FULL_DAY" | "HALF_DAY";

interface CoverageCell {
  branchId: string;
  branchName: string;
  required: number;
  actual: number;
  status: string;
  shortage: number;
  candidates: string[];
}

interface StaffToday {
  id: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  status: ShiftStatus;
  branchId: string | null;
  branchName: string | null;
  shiftLength: ShiftLength;
  fromOverride: boolean;
  otAmount: number;
  isPaidLeave: boolean;
}

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

const statusLabel: Record<ShiftStatus, string> = {
  WORKING: "ทำงาน",
  OFF: "หยุด",
  AVAILABLE: "ว่าง",
  NOT_SCHEDULED: "ไม่เข้ากะ",
};

const weekdayLabel: Record<string, string> = {
  MON: "จันทร์", TUE: "อังคาร", WED: "พุธ", THU: "พฤหัส", FRI: "ศุกร์", SAT: "เสาร์", SUN: "อาทิตย์",
};

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export default function TodayPage() {
  const [date, setDate] = useState(todayStr());
  const [weekday, setWeekday] = useState<string>("");
  const [coverage, setCoverage] = useState<CoverageCell[]>([]);
  const [staff, setStaff] = useState<StaffToday[]>([]);
  const [available, setAvailable] = useState<string[]>([]);
  const [off, setOff] = useState<string[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [overrideValue, setOverrideValue] = useState("OFF");
  const [overrideNote, setOverrideNote] = useState("");
  const [otAmountValue, setOtAmountValue] = useState("0");
  const [isPaidLeaveValue, setIsPaidLeaveValue] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/today?date=${date}`);
    const data = await res.json();
    if (res.ok) {
      setWeekday(data.weekday);
      setCoverage(data.coverage);
      setStaff(data.staff);
      setAvailable(data.available);
      setOff(data.off);
      setBranches(data.branches);
    }
    setLoading(false);
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  // Always seed the edit form from this row's CURRENT resolved status/branch —
  // without this, a stale value from a previous edit could get silently
  // resaved alongside a new OT amount, corrupting that day's schedule/coverage.
  function startEdit(s: StaffToday) {
    setEditingId(s.id);
    if (s.status === "WORKING" && s.branchId) {
      setOverrideValue(`${s.shiftLength === "HALF_DAY" ? "H" : "B"}:${s.branchId}`);
    } else {
      setOverrideValue(s.status);
    }
    setOverrideNote("");
    setOtAmountValue(String(s.otAmount ?? 0));
    setIsPaidLeaveValue(s.isPaidLeave ?? false);
  }

  async function saveOverride(staffId: string) {
    setError(null);
    let status: ShiftStatus;
    let branchId: string | null = null;
    let shiftLength: ShiftLength = "FULL_DAY";
    if (overrideValue.startsWith("B:")) {
      status = "WORKING";
      branchId = overrideValue.slice(2);
    } else if (overrideValue.startsWith("H:")) {
      status = "WORKING";
      branchId = overrideValue.slice(2);
      shiftLength = "HALF_DAY";
    } else {
      status = overrideValue as ShiftStatus;
    }
    const res = await fetch("/api/today", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        staffId,
        date,
        status,
        branchId,
        shiftLength,
        note: overrideNote || undefined,
        otAmount: otAmountValue ? Number(otAmountValue) : 0,
        isPaidLeave: status === "OFF" ? isPaidLeaveValue : false,
      }),
    });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setEditingId(null);
    setOverrideNote("");
    load();
  }

  const shortBranches = coverage.filter((c) => c.shortage > 0);

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">เช็คสถานะรายวัน</h1>
      <p className="mb-4 text-sm text-gray-500">
        เลือกวันที่แล้วดูได้เลยว่าสาขาไหนขาดคน ใครว่าง ใครหยุด — กด &quot;แก้เฉพาะวันนี้&quot; ถ้าเกิดเหตุจริง เช่น ลาป่วย/สลับ
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">วันที่</label>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none" />
        {weekday && <span className="rounded-full bg-brand-50 px-3 py-1 text-sm font-bold text-brand-700">{weekdayLabel[weekday]}</span>}
        <span className={`rounded-full px-4 py-1 text-sm font-extrabold text-white ${shortBranches.length > 0 ? "bg-orange-500" : "bg-green-500"}`}>
          {shortBranches.length > 0 ? `⚠ ขาดคน ${shortBranches.length} สาขา` : "✓ ครบทุกสาขา"}
        </span>
      </div>

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h2 className="mb-2 text-lg font-bold text-gray-800">สถานะสาขา</h2>
            <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-4 py-3">สาขา</th>
                    <th className="px-4 py-3 text-center">ต้องการ</th>
                    <th className="px-4 py-3 text-center">มี</th>
                    <th className="px-4 py-3">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {coverage.map((c) => {
                    const zeroRequired = c.required === 0 && c.actual === 0;
                    return (
                      <Fragment key={c.branchId}>
                        <tr className={`border-t border-gray-100 ${c.shortage > 0 ? "bg-orange-50" : ""}`}>
                          <td className="px-4 py-2 font-bold text-gray-800">{c.branchName}</td>
                          <td className="px-4 py-2 text-center font-bold text-gray-600">{c.required}</td>
                          <td className="px-4 py-2 text-center font-bold text-gray-600">{c.actual}</td>
                          <td className="px-4 py-2">
                            {zeroRequired ? (
                              <span className="text-xs text-gray-300">-</span>
                            ) : (
                              <span
                                className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${
                                  c.shortage > 0
                                    ? "bg-orange-500 text-white"
                                    : c.actual > c.required
                                      ? "bg-blue-100 text-blue-700"
                                      : "bg-green-100 text-green-700"
                                }`}
                              >
                                {c.status}
                              </span>
                            )}
                          </td>
                        </tr>
                        {c.shortage > 0 && (
                          <tr className="bg-orange-50">
                            <td colSpan={4} className="px-4 pb-2 text-xs">
                              <span className="font-bold text-orange-700">ใครไปแทนได้บ้าง: </span>
                              <span className="text-gray-700">{c.candidates.length > 0 ? c.candidates.join(", ") : "ไม่มีใครว่าง/เข้าเงื่อนไขวันนี้"}</span>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-yellow-200 bg-yellow-50 p-4">
                <p className="mb-1 text-sm font-extrabold text-yellow-800">🟡 ว่าง (เรียกไปแทนได้)</p>
                <p className="text-sm font-medium text-gray-700">{available.length > 0 ? available.join(", ") : "— ไม่มี —"}</p>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-gray-100 p-4">
                <p className="mb-1 text-sm font-extrabold text-gray-600">⚪ หยุดวันนี้</p>
                <p className="text-sm font-medium text-gray-700">{off.length > 0 ? off.join(", ") : "— ไม่มี —"}</p>
              </div>
            </div>
          </div>

          <div>
            <h2 className="mb-2 text-lg font-bold text-gray-800">รายคน</h2>
            <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-4 py-3">ชื่อ</th>
                    <th className="px-4 py-3">วันนี้</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {staff.map((s) => (
                    <tr key={s.id} className="border-t border-gray-100">
                      <td className="px-4 py-2 font-bold text-gray-800">{s.name}</td>
                      <td className="px-4 py-2">
                        {s.status === "WORKING" ? (
                          <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${s.shiftLength === "HALF_DAY" ? "bg-teal-100 text-teal-800" : "bg-green-100 text-green-800"}`}>
                            {s.branchName}
                            {s.shiftLength === "HALF_DAY" && " (ครึ่งวัน 15:00-ปิด)"}
                          </span>
                        ) : s.status === "OFF" ? (
                          <span className="rounded-full bg-gray-200 px-2.5 py-1 text-xs font-bold text-gray-600">{statusLabel[s.status]}</span>
                        ) : s.status === "AVAILABLE" ? (
                          <span className="rounded-full bg-yellow-100 px-2.5 py-1 text-xs font-bold text-yellow-800">{statusLabel[s.status]}</span>
                        ) : (
                          <span className="text-xs text-gray-400">{statusLabel[s.status]}</span>
                        )}
                        {s.fromOverride && (
                          <span className="ml-1 rounded-full bg-purple-100 px-2 py-0.5 text-xs font-bold text-purple-700" title="แก้เฉพาะวันนี้">
                            แก้แล้ว
                          </span>
                        )}
                        {s.otAmount > 0 && (
                          <span className="ml-1 rounded-full bg-purple-100 px-2 py-0.5 text-xs font-bold text-purple-700">+OT {s.otAmount.toLocaleString()} ฿</span>
                        )}
                        {s.isPaidLeave && <span className="ml-1 rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-700">ลา (ไม่หักเงิน)</span>}
                      </td>
                      <td className="px-4 py-2 text-right">
                        {editingId === s.id ? (
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            <select value={overrideValue} onChange={(e) => setOverrideValue(e.target.value)} className="rounded border border-gray-300 px-1 py-1 text-xs">
                              <option value="OFF">หยุด</option>
                              <option value="AVAILABLE">ว่าง</option>
                              <option value="NOT_SCHEDULED">ไม่เข้ากะ</option>
                              {branches.map((b) => (
                                <option key={b.id} value={`B:${b.id}`}>{b.name}</option>
                              ))}
                              {s.employeeType === "PART_TIME" &&
                                branches.map((b) => (
                                  <option key={`half-${b.id}`} value={`H:${b.id}`}>{b.name} (ครึ่งวัน 15:00-ปิด)</option>
                                ))}
                            </select>
                            <input
                              type="number"
                              min={0}
                              step="1"
                              placeholder="OT (บาท)"
                              value={otAmountValue}
                              onChange={(e) => setOtAmountValue(e.target.value)}
                              className="w-20 rounded border border-gray-300 px-1 py-1 text-xs"
                              title="ยอด OT (บาท)"
                            />
                            {overrideValue === "OFF" && (
                              <label className="flex items-center gap-1 text-xs text-gray-600">
                                <input type="checkbox" checked={isPaidLeaveValue} onChange={(e) => setIsPaidLeaveValue(e.target.checked)} />
                                ลาไม่หักเงิน
                              </label>
                            )}
                            <input
                              placeholder="เหตุผล"
                              value={overrideNote}
                              onChange={(e) => setOverrideNote(e.target.value)}
                              className="w-20 rounded border border-gray-300 px-1 py-1 text-xs"
                            />
                            <button onClick={() => saveOverride(s.id)} className="rounded-full bg-brand-600 px-2 py-1 text-xs text-white">
                              บันทึก
                            </button>
                            <button onClick={() => setEditingId(null)} className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-600">
                              ยกเลิก
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-1">
                            {(s.otAmount > 0 || s.isPaidLeave) && (
                              <Link
                                href={`/print/ot-leave?kind=branch&employeeId=${s.id}&date=${date}`}
                                target="_blank"
                                className="rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-700 hover:bg-amber-200"
                              >
                                🖨️ พิมพ์ใบ
                              </Link>
                            )}
                            <button onClick={() => startEdit(s)} className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-600">
                              แก้เฉพาะวันนี้
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
