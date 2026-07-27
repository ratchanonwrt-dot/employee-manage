"use client";

import { useCallback, useEffect, useState } from "react";

type ShiftStatus = "WORKING" | "OFF" | "AVAILABLE" | "NOT_SCHEDULED";

type ShiftLength = "FULL_DAY" | "HALF_DAY";

interface Cell {
  date: string;
  status: ShiftStatus;
  branchName: string | null;
  shiftLength: ShiftLength;
  fromOverride: boolean;
}

interface Row {
  id: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  cells: Cell[];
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

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

const typeShort: Record<Row["employeeType"], string> = { ROTATING: "1", FIXED: "2", PART_TIME: "PT" };

function cellDisplay(c: Cell): { text: string; cls: string } {
  if (c.status === "WORKING") {
    // Compact: first 3 chars of branch name; half-day PT shifts get a "½" marker + a distinct color.
    const text = (c.branchName ?? "?").slice(0, 3) + (c.shiftLength === "HALF_DAY" ? "½" : "");
    const cls = c.shiftLength === "HALF_DAY" ? "bg-teal-100 font-bold text-teal-800" : "bg-green-100 font-bold text-green-800";
    return { text, cls };
  }
  if (c.status === "OFF") return { text: "หยุด", cls: "bg-gray-300 font-bold text-gray-600" };
  if (c.status === "AVAILABLE") return { text: "ว่าง", cls: "bg-yellow-100 font-bold text-yellow-800" };
  return { text: "-", cls: "text-gray-300" };
}

export default function CalendarPage() {
  const [month, setMonth] = useState(currentMonth());
  const [dates, setDates] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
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
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">ปฏิทินรายเดือน</h1>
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
                      const d = cellDisplay(c);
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
