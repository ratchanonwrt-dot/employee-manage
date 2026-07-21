"use client";

import { useCallback, useEffect, useState } from "react";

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

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

const typeShort: Record<SummaryRow["employeeType"], string> = { ROTATING: "1", FIXED: "2", PART_TIME: "PT" };
const typeBadge: Record<SummaryRow["employeeType"], string> = {
  ROTATING: "bg-blue-100 text-blue-700",
  FIXED: "bg-gray-100 text-gray-600",
  PART_TIME: "bg-amber-100 text-amber-700",
};

export default function SummaryPage() {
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
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">สรุปประจำเดือน</h1>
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
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${typeBadge[r.employeeType]}`}>{typeShort[r.employeeType]}</span>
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
