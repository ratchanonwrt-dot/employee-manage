"use client";

import { useCallback, useEffect, useState } from "react";

type ShiftStatus = "WORKING" | "OFF" | "AVAILABLE" | "NOT_SCHEDULED";

interface Cell {
  date: string;
  status: ShiftStatus;
  branchName: string | null;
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
    // Compact: first 3 chars of branch name
    return { text: (c.branchName ?? "?").slice(0, 3), cls: "bg-green-50 text-green-800" };
  }
  if (c.status === "OFF") return { text: "หยุด", cls: "bg-gray-200 text-gray-600" };
  if (c.status === "AVAILABLE") return { text: "ว่าง", cls: "bg-yellow-50 text-yellow-700" };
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
      <h1 className="mb-1 text-xl font-bold text-gray-800">ปฏิทินรายเดือน</h1>
      <p className="mb-4 text-sm text-gray-500">
        ขยายตารางเวรประจำสัปดาห์เป็นทั้งเดือน — ค่ารถรวม วันทำงาน/วันหยุดจริง และเช็ควันหยุดขั้นต่ำตามกฎหมายแรงงาน
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm text-gray-600">เดือน</label>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${totalShort > 0 ? "bg-orange-100 text-orange-700" : "bg-green-100 text-green-700"}`}>
          รวมช่องขาดทั้งเดือน: {totalShort}
        </span>
      </div>

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <>
          <h2 className="mb-2 text-lg font-semibold text-gray-800">ภาพรวมรายวัน</h2>
          <div className="mb-6 grid grid-cols-7 gap-1 sm:gap-2">
            {daySummaries.map((d) => (
              <div
                key={d.date}
                title={d.shortBranches.join(", ")}
                className={`rounded-lg border p-1 text-center text-xs sm:p-2 ${
                  d.shortCount >= 3
                    ? "border-red-200 bg-red-50 text-red-700"
                    : d.shortCount > 0
                      ? "border-orange-200 bg-orange-50 text-orange-700"
                      : "border-green-100 bg-green-50 text-green-700"
                }`}
              >
                <div className="font-bold">{Number(d.date.slice(8, 10))}</div>
                <div>{d.shortCount === 0 ? "ครบ" : `ขาด ${d.shortCount}`}</div>
              </div>
            ))}
          </div>

          <h2 className="mb-2 text-lg font-semibold text-gray-800">รายละเอียดรายคน</h2>
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="text-xs">
              <thead className="bg-gray-50 text-left text-gray-500">
                <tr>
                  <th className="sticky left-0 bg-gray-50 px-2 py-2">ชื่อ</th>
                  <th className="px-1 py-2">ปท.</th>
                  {dates.map((d) => (
                    <th key={d} className="px-1 py-2 text-center">{Number(d.slice(8, 10))}</th>
                  ))}
                  <th className="px-2 py-2 text-right">ค่ารถรวม</th>
                  <th className="px-2 py-2 text-center">ทำงาน</th>
                  <th className="px-2 py-2 text-center">หยุด</th>
                  <th className="px-2 py-2 text-center">หยุดขาด</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100">
                    <td className="sticky left-0 whitespace-nowrap bg-white px-2 py-1 font-medium">{r.name}</td>
                    <td className="px-1 py-1 text-center text-gray-400">{typeShort[r.employeeType]}</td>
                    {r.cells.map((c) => {
                      const d = cellDisplay(c);
                      return (
                        <td key={c.date} title={c.branchName ?? undefined} className={`px-1 py-1 text-center ${d.cls} ${c.fromOverride ? "ring-1 ring-purple-400" : ""}`}>
                          {d.text}
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap px-2 py-1 text-right text-gray-600">{r.transportTotal.toLocaleString()} ฿</td>
                    <td className="px-2 py-1 text-center text-gray-600">{r.workDays}</td>
                    <td className="px-2 py-1 text-center text-gray-600">{r.offDays}</td>
                    <td className={`px-2 py-1 text-center font-medium ${r.offDeficit > 0 ? "bg-red-50 text-red-600" : "text-green-600"}`}>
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
