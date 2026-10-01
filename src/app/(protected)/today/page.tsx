"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import DateInput from "@/components/DateInput";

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
function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function DayView() {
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
  const [error, setError] = useState<string | null>(null);
  const [expandedBranchId, setExpandedBranchId] = useState<string | null>(null);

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
  // without this, a stale value from a previous edit could get silently resaved.
  function startEdit(s: StaffToday) {
    setEditingId(s.id);
    if (s.status === "WORKING" && s.branchId) {
      setOverrideValue(`${s.shiftLength === "HALF_DAY" ? "H" : "B"}:${s.branchId}`);
    } else {
      setOverrideValue(s.status);
    }
    setOverrideNote("");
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
      body: JSON.stringify({ staffId, date, status, branchId, shiftLength, note: overrideNote || undefined }),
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

  function rosterFor(branchId: string) {
    return staff.filter((s) => s.status === "WORKING" && s.branchId === branchId);
  }

  return (
    <div>
      <p className="mb-4 text-sm text-gray-500">
        เลือกวันที่แล้วดูได้เลยว่าสาขาไหนขาดคน ใครว่าง ใครหยุด — กด &quot;แก้เฉพาะวันนี้&quot; ถ้าเกิดเหตุจริง เช่น ลาป่วย/สลับ
        (บันทึก OT/ขาด/ลา/เบิก ได้ที่หน้า &quot;OT/ขาด/ลา/เบิก&quot; · พนักงาน Part-time จัดกะแยกที่หน้า &quot;จัดกะพนักงาน Part-time&quot;)
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">วันที่</label>
        <DateInput value={date} onChange={(v) => setDate(v)} className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none" />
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
            <p className="mb-2 text-xs text-gray-400">กดที่ชื่อสาขาเพื่อดูว่าวันนี้ใครยืนบ้าง</p>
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
                    const isExpanded = expandedBranchId === c.branchId;
                    return (
                      <Fragment key={c.branchId}>
                        <tr
                          onClick={() => setExpandedBranchId(isExpanded ? null : c.branchId)}
                          className={`cursor-pointer border-t border-gray-100 hover:bg-brand-50/60 ${c.shortage > 0 ? "bg-orange-50" : ""} ${isExpanded ? "bg-brand-50" : ""}`}
                        >
                          <td className="px-4 py-2 font-bold text-gray-800">
                            {c.branchName}
                            <span className="ml-1 text-gray-300">{isExpanded ? "▲" : "▼"}</span>
                          </td>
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
                        {isExpanded && (
                          <tr className="bg-brand-50/60">
                            <td colSpan={4} className="px-4 pb-3 pt-1">
                              {(() => {
                                const roster = rosterFor(c.branchId);
                                return roster.length === 0 ? (
                                  <p className="text-xs text-gray-400">ไม่มีใครยืนสาขานี้วันนี้</p>
                                ) : (
                                  <div className="flex flex-wrap gap-1.5">
                                    {roster.map((s) => (
                                      <span
                                        key={s.id}
                                        className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                                          s.employeeType === "PART_TIME" ? "bg-amber-100 text-amber-800" : "bg-green-100 text-green-800"
                                        }`}
                                      >
                                        {s.name}
                                        {s.shiftLength === "HALF_DAY" && " (½)"}
                                        {s.employeeType === "PART_TIME" && " · PT"}
                                      </span>
                                    ))}
                                  </div>
                                );
                              })()}
                            </td>
                          </tr>
                        )}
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
            <h2 className="mb-2 text-lg font-bold text-gray-800">รายคน (ไม่รวม Part-time)</h2>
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
                  {staff.filter((s) => s.employeeType !== "PART_TIME").map((s) => (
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
                          <button onClick={() => startEdit(s)} className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-600">
                            แก้เฉพาะวันนี้
                          </button>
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

type MonthShiftStatus = "WORKING" | "OFF" | "AVAILABLE" | "NOT_SCHEDULED";

interface MonthCell {
  date: string;
  status: MonthShiftStatus;
  branchName: string | null;
  shiftLength: ShiftLength;
  fromOverride: boolean;
}

interface MonthRow {
  id: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  cells: MonthCell[];
  workDays: number;
  offDays: number;
  transportTotal: number;
  minDaysOff: number;
  offDeficit: number;
}

interface DaySummary {
  date: string;
  weekday: string;
  shortCount: number;
  shortBranches: string[];
}

const typeShort: Record<MonthRow["employeeType"], string> = { ROTATING: "1", FIXED: "2", PART_TIME: "PT" };

function monthCellDisplay(c: MonthCell): { text: string; cls: string } {
  if (c.status === "WORKING") {
    const text = (c.branchName ?? "?").slice(0, 3) + (c.shiftLength === "HALF_DAY" ? "½" : "");
    const cls = c.shiftLength === "HALF_DAY" ? "bg-teal-100 font-bold text-teal-800" : "bg-green-100 font-bold text-green-800";
    return { text, cls };
  }
  if (c.status === "OFF") return { text: "หยุด", cls: "bg-gray-300 font-bold text-gray-600" };
  if (c.status === "AVAILABLE") return { text: "ว่าง", cls: "bg-yellow-100 font-bold text-yellow-800" };
  return { text: "-", cls: "text-gray-300" };
}

function MonthView() {
  const [month, setMonth] = useState(currentMonth());
  const [dates, setDates] = useState<string[]>([]);
  const [rows, setRows] = useState<MonthRow[]>([]);
  const [daySummaries, setDaySummaries] = useState<DaySummary[]>([]);
  const [totalShort, setTotalShort] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/calendar?month=${month}`);
    const data = await res.json();
    if (res.ok) {
      setDates(data.dates);
      setRows(data.rows);
      setDaySummaries(data.daySummaries);
      setTotalShort(data.totalShortCells);
    }
    setLoading(false);
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <p className="mb-4 text-sm text-gray-500">
        ขยายตารางเวรประจำสัปดาห์เป็นทั้งเดือน — ค่ารถรวม วันทำงาน/วันหยุดจริง และเช็ควันหยุดขั้นต่ำตามกฎหมายแรงงาน
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">เดือน</label>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none" />
        <span className={`rounded-full px-4 py-1 text-sm font-extrabold text-white ${totalShort > 0 ? "bg-orange-500" : "bg-green-500"}`}>
          {totalShort > 0 ? `⚠ รวมช่องขาดทั้งเดือน: ${totalShort}` : "✓ ครบทั้งเดือน"}
        </span>
      </div>

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <>
          <h2 className="mb-2 text-lg font-bold text-gray-800">ภาพรวมรายวัน</h2>
          <div className="mb-6 grid grid-cols-7 gap-1 sm:gap-2">
            {daySummaries.map((d) => (
              <div
                key={d.date}
                title={d.shortBranches.join(", ")}
                className={`rounded-xl border-2 p-1 text-center text-xs sm:p-2 ${
                  d.shortCount >= 3
                    ? "border-red-300 bg-red-100 text-red-700"
                    : d.shortCount > 0
                      ? "border-orange-300 bg-orange-100 text-orange-700"
                      : "border-green-200 bg-green-50 text-green-700"
                }`}
              >
                <div className="text-base font-extrabold">{Number(d.date.slice(8, 10))}</div>
                <div className="font-bold">{d.shortCount === 0 ? "ครบ" : `ขาด ${d.shortCount}`}</div>
              </div>
            ))}
          </div>

          <h2 className="mb-2 text-lg font-bold text-gray-800">รายละเอียดรายคน</h2>
          <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
            <table className="text-xs">
              <thead className="bg-gray-50 text-left font-bold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="sticky left-0 bg-gray-50 px-2 py-2">ชื่อ</th>
                  <th className="px-1 py-2">ปท.</th>
                  {dates.map((d) => (
                    <th key={d} className="px-1 py-2 text-center">{Number(d.slice(8, 10))}</th>
                  ))}
                  <th className="bg-brand-50 px-2 py-2 text-right text-brand-700">ค่ารถรวม</th>
                  <th className="px-2 py-2 text-center">ทำงาน</th>
                  <th className="px-2 py-2 text-center">หยุด</th>
                  <th className="px-2 py-2 text-center">หยุดขาด</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100">
                    <td className="sticky left-0 whitespace-nowrap bg-white px-2 py-1 font-bold text-gray-800">{r.name}</td>
                    <td className="px-1 py-1 text-center">
                      <span className={`rounded px-1 font-bold ${r.employeeType === "ROTATING" ? "bg-blue-100 text-blue-700" : r.employeeType === "PART_TIME" ? "bg-amber-100 text-amber-700" : "bg-gray-100 text-gray-500"}`}>
                        {typeShort[r.employeeType]}
                      </span>
                    </td>
                    {r.cells.map((c) => {
                      const d = monthCellDisplay(c);
                      return (
                        <td
                          key={c.date}
                          title={c.branchName ? `${c.branchName}${c.shiftLength === "HALF_DAY" ? " (ครึ่งวัน 15:00-ปิดร้าน)" : ""}` : undefined}
                          className={`px-1 py-1 text-center ${d.cls} ${c.fromOverride ? "ring-2 ring-purple-400" : ""}`}
                        >
                          {d.text}
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap bg-brand-50 px-2 py-1 text-right font-extrabold text-brand-700">{r.transportTotal.toLocaleString()} ฿</td>
                    <td className="px-2 py-1 text-center font-bold text-gray-700">{r.workDays}</td>
                    <td className="px-2 py-1 text-center font-bold text-gray-700">{r.offDays}</td>
                    <td className={`px-2 py-1 text-center font-extrabold ${r.offDeficit > 0 ? "bg-red-500 text-white" : "text-green-600"}`}>
                      {r.offDeficit > 0 ? `ขาด ${r.offDeficit} วัน` : "ครบ"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-gray-400">
            ช่องที่มีกรอบม่วง = แก้เฉพาะวันนั้น (จากหน้า &quot;วันนี้&quot;) · &quot;หยุดขาด&quot; = วันหยุดจริงน้อยกว่าขั้นต่ำ ({rows[0]?.minDaysOff ?? 4} วัน/เดือน) เข้าเกณฑ์ต้องจ่าย OT หรือจัดวันหยุดเพิ่ม
          </p>
        </>
      )}
    </div>
  );
}

interface BranchDay {
  name: string;
  days: number;
}

interface SummaryRow {
  id: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  branches: BranchDay[];
  workDays: number;
  offDays: number;
  availableDays: number;
  transportTotal: number;
}

const summaryTypeShort: Record<SummaryRow["employeeType"], string> = { ROTATING: "1", FIXED: "2", PART_TIME: "PT" };
const summaryTypeBadge: Record<SummaryRow["employeeType"], string> = {
  ROTATING: "bg-blue-100 text-blue-700",
  FIXED: "bg-gray-100 text-gray-600",
  PART_TIME: "bg-amber-100 text-amber-700",
};

function SummaryView() {
  const [month, setMonth] = useState(currentMonth());
  const [rows, setRows] = useState<SummaryRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/summary?month=${month}`);
    const data = await res.json();
    if (res.ok) setRows(data.summary);
    setLoading(false);
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <p className="mb-4 text-sm text-gray-500">พนักงานแต่ละคนทำงานสาขาไหนไปกี่วันในเดือนที่เลือก — ดึงจากตารางเวร + การแก้เฉพาะวันทั้งหมด</p>

      <div className="mb-4 flex items-center gap-3">
        <label className="text-sm font-bold text-gray-700">เดือน</label>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none"
        />
      </div>

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">ชื่อ</th>
                <th className="px-4 py-3">ประเภท</th>
                <th className="px-4 py-3">สาขาที่ทำ (จำนวนวัน)</th>
                <th className="px-4 py-3 text-center">ทำงานรวม</th>
                <th className="px-4 py-3 text-center">หยุด</th>
                <th className="px-4 py-3 text-center">ว่าง</th>
                <th className="bg-brand-50 px-4 py-3 text-right text-brand-700">ค่ารถรวม</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-gray-400">
                    ไม่พบพนักงาน
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100">
                    <td className="px-4 py-2 font-bold text-gray-800">{r.name}</td>
                    <td className="px-4 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${summaryTypeBadge[r.employeeType]}`}>{summaryTypeShort[r.employeeType]}</span>
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex flex-wrap gap-1">
                        {r.branches.length === 0 ? (
                          <span className="text-xs text-gray-300">-</span>
                        ) : (
                          r.branches.map((b) => (
                            <span key={b.name} className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800">
                              {b.name} ×{b.days}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2 text-center font-extrabold text-gray-700">{r.workDays}</td>
                    <td className="px-4 py-2 text-center font-bold text-gray-500">{r.offDays}</td>
                    <td className="px-4 py-2 text-center font-bold text-yellow-700">{r.availableDays}</td>
                    <td className="bg-brand-50 px-4 py-2 text-right font-extrabold text-brand-700">{r.transportTotal.toLocaleString()} ฿</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function TodayPage() {
  const [tab, setTab] = useState<"day" | "month" | "summary">("day");

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">เช็คสถานะรายวัน / ปฏิทิน / สรุปเดือน</h1>

      <div className="mb-4 flex flex-wrap gap-2">
        <button
          onClick={() => setTab("day")}
          className={clsx("rounded-full px-4 py-2 text-sm font-bold", tab === "day" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}
        >
          ☀️ วันนี้
        </button>
        <button
          onClick={() => setTab("month")}
          className={clsx("rounded-full px-4 py-2 text-sm font-bold", tab === "month" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}
        >
          📅 ปฏิทินรายเดือน
        </button>
        <button
          onClick={() => setTab("summary")}
          className={clsx("rounded-full px-4 py-2 text-sm font-bold", tab === "summary" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}
        >
          📋 สรุปเดือน
        </button>
      </div>

      {tab === "day" ? <DayView /> : tab === "month" ? <MonthView /> : <SummaryView />}
    </div>
  );
}
