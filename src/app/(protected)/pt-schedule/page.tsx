"use client";

import { useCallback, useEffect, useState } from "react";

type ShiftStatus = "WORKING" | "OFF" | "AVAILABLE" | "NOT_SCHEDULED";
type ShiftLength = "FULL_DAY" | "HALF_DAY";

interface WeekCell {
  date: string;
  status: ShiftStatus;
  branchId: string | null;
  branchName: string | null;
  shiftLength: ShiftLength;
}

interface PtStaff {
  id: string;
  name: string;
  branchId: string | null;
  allowedBranchIds: string[];
  today: WeekCell;
  week: WeekCell[];
}

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

const WEEKDAY_SHORT = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function cellDisplay(c: WeekCell): { text: string; cls: string } {
  if (c.status === "WORKING") {
    const text = (c.branchName ?? "?").slice(0, 6) + (c.shiftLength === "HALF_DAY" ? " ½" : "");
    const cls = c.shiftLength === "HALF_DAY" ? "bg-teal-100 font-bold text-teal-800" : "bg-green-100 font-bold text-green-800";
    return { text, cls };
  }
  if (c.status === "OFF") return { text: "หยุด", cls: "bg-gray-300 font-bold text-gray-600" };
  if (c.status === "AVAILABLE") return { text: "ว่าง", cls: "bg-yellow-100 font-bold text-yellow-800" };
  return { text: "-", cls: "text-gray-300" };
}

function valueFor(c: WeekCell): string {
  if (c.status === "WORKING") return `B:${c.branchId}`;
  return c.status;
}

export default function PtSchedulePage() {
  const [date, setDate] = useState(todayStr());
  const [staff, setStaff] = useState<PtStaff[]>([]);
  const [weekDates, setWeekDates] = useState<string[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<Record<string, string>>({});
  const [halfDay, setHalfDay] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/pt-schedule?date=${date}`);
    const data = await res.json();
    if (res.ok) {
      setStaff(data.staff);
      setWeekDates(data.weekDates);
      setBranches(data.branches);
      setPending(Object.fromEntries(data.staff.map((s: PtStaff) => [s.id, valueFor(s.today)])));
      setHalfDay(Object.fromEntries(data.staff.map((s: PtStaff) => [s.id, s.today.status === "WORKING" && s.today.shiftLength === "HALF_DAY"])));
    }
    setLoading(false);
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  function optionsFor(s: PtStaff): BranchItem[] {
    return branches.filter((b) => b.id === s.branchId || s.allowedBranchIds.includes(b.id));
  }

  async function save(s: PtStaff) {
    const value = pending[s.id] ?? valueFor(s.today);
    let status: ShiftStatus;
    let branchId: string | null = null;
    let shiftLength: ShiftLength = "FULL_DAY";
    if (value.startsWith("B:")) {
      status = "WORKING";
      branchId = value.slice(2);
      shiftLength = halfDay[s.id] ? "HALF_DAY" : "FULL_DAY";
    } else {
      status = value as ShiftStatus;
    }
    setSavingId(s.id);
    setError(null);
    const res = await fetch("/api/today", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ staffId: s.id, date, status, branchId, shiftLength, note: notes[s.id] || undefined }),
    });
    setSavingId(null);
    if (!res.ok) {
      const data = await res.json();
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    load();
  }

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">จัดกะพนักงาน Part-time</h1>
      <p className="mb-4 text-sm text-gray-500">
        กรอกเป็นรายวัน แยกออกจากตารางเวรรวมของพนักงานประจำ — ยังนับรวมในการเช็คขาดคนของสาขาที่หน้า &quot;วันนี้&quot; เหมือนเดิม
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">วันที่</label>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none" />
      </div>

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : staff.length === 0 ? (
        <p className="text-gray-400">ยังไม่มีพนักงาน Part-time ในระบบ</p>
      ) : (
        <>
          <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">ชื่อ</th>
                  <th className="px-4 py-3">กะวันนี้</th>
                  <th className="px-4 py-3">หมายเหตุ</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {staff.map((s) => (
                  <tr key={s.id} className="border-t border-gray-100">
                    <td className="px-4 py-2 font-bold text-gray-800">{s.name}</td>
                    <td className="px-4 py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={pending[s.id] ?? valueFor(s.today)}
                          onChange={(e) => setPending((prev) => ({ ...prev, [s.id]: e.target.value }))}
                          className="rounded border border-gray-300 px-2 py-1 text-xs"
                        >
                          <option value="NOT_SCHEDULED">ไม่เข้ากะ</option>
                          <option value="OFF">หยุด</option>
                          <option value="AVAILABLE">ว่าง</option>
                          {optionsFor(s).map((b) => (
                            <option key={b.id} value={`B:${b.id}`}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                        {(pending[s.id] ?? valueFor(s.today)).startsWith("B:") && (
                          <label className="flex items-center gap-1 text-xs text-gray-600">
                            <input
                              type="checkbox"
                              checked={halfDay[s.id] ?? false}
                              onChange={(e) => setHalfDay((prev) => ({ ...prev, [s.id]: e.target.checked }))}
                            />
                            ครึ่งวัน (15:00-ปิด)
                          </label>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      <input
                        placeholder="เหตุผล (ถ้ามี)"
                        value={notes[s.id] ?? ""}
                        onChange={(e) => setNotes((prev) => ({ ...prev, [s.id]: e.target.value }))}
                        className="w-32 rounded border border-gray-300 px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        onClick={() => save(s)}
                        disabled={savingId === s.id}
                        className="rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-white disabled:opacity-50"
                      >
                        {savingId === s.id ? "..." : "บันทึก"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 className="mb-2 mt-6 text-lg font-bold text-gray-800">ภาพรวมสัปดาห์นี้</h2>
          <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">ชื่อ</th>
                  {weekDates.map((d, i) => (
                    <th key={d} className={`px-2 py-3 text-center ${d === date ? "bg-brand-50 text-brand-700" : ""}`}>
                      {WEEKDAY_SHORT[i]}
                      <div className="text-[10px] font-normal normal-case text-gray-400">{Number(d.slice(8, 10))}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {staff.map((s) => (
                  <tr key={s.id} className="border-t border-gray-100">
                    <td className="whitespace-nowrap px-4 py-2 font-bold text-gray-800">{s.name}</td>
                    {s.week.map((c) => {
                      const d = cellDisplay(c);
                      return (
                        <td key={c.date} className={`px-1 py-1 text-center text-xs ${d.cls} ${c.date === date ? "ring-2 ring-inset ring-brand-300" : ""}`}>
                          {d.text}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
