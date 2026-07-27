"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";

interface PayrollRow {
  id: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  salary: number;
  monthlyWorkDays: number;
  rangeWorkDays: number;
  rangeOffDays: number;
  otDays: number;
  halfDays: number;
  basePay: number;
  otPay: number;
  transportTotal: number;
  utilityDeduction: number;
  utilityBillEntered: boolean;
  totalPay: number;
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}
function daysInMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
function pad(n: number) {
  return String(n).padStart(2, "0");
}

const typeShort: Record<PayrollRow["employeeType"], string> = { ROTATING: "1", FIXED: "2", PART_TIME: "PT" };

export default function PayrollPage() {
  const [month, setMonth] = useState(currentMonth());
  const [startDay, setStartDay] = useState(1);
  const [endDay, setEndDay] = useState(7);
  const [rows, setRows] = useState<PayrollRow[]>([]);
  const [otRate, setOtRate] = useState(500);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const totalMonthDays = daysInMonth(month);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const start = `${month}-${pad(startDay)}`;
    const end = `${month}-${pad(Math.min(endDay, totalMonthDays))}`;
    const res = await fetch(`/api/payroll?start=${start}&end=${end}`);
    const data = await res.json();
    if (res.ok) {
      setRows(data.rows);
      setOtRate(data.otRate);
    } else {
      setError(data.error ?? "โหลดข้อมูลไม่สำเร็จ");
      setRows([]);
    }
    setLoading(false);
  }, [month, startDay, endDay, totalMonthDays]);

  useEffect(() => {
    load();
  }, [load]);

  function preset(s: number, e: number) {
    setStartDay(s);
    setEndDay(e);
  }

  const grandTotal = rows.reduce((sum, r) => sum + r.totalPay, 0);

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">คำนวณเงินเดือน/ค่าแรง</h1>
      <p className="mb-4 text-sm text-gray-500">
        พนักงานประจำ: หารตามวันทำงานจริง + OT {otRate.toLocaleString()} บาท/วัน (ถูกเรียกมาทำวันที่ควรหยุด) · Part-time: ค่าแรง/วัน × วันที่มาทำงาน (กะครึ่งวัน 15:00-ปิดร้าน คิด 400 บาท/กะ) · บวกค่ารถ (เฉพาะพนักงานหอ) · หักค่าน้ำค่าไฟห้องพัก (เฉพาะพนักงานหอที่มีห้อง)
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">เดือน</label>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none"
        />

        <div className="flex gap-1">
          <button
            onClick={() => preset(1, 7)}
            className={clsx("rounded-full px-3 py-1 text-xs font-bold", startDay === 1 && endDay === 7 ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}
          >
            1-7
          </button>
          <button
            onClick={() => preset(1, 15)}
            className={clsx("rounded-full px-3 py-1 text-xs font-bold", startDay === 1 && endDay === 15 ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}
          >
            1-15
          </button>
          <button
            onClick={() => preset(16, 30)}
            className={clsx("rounded-full px-3 py-1 text-xs font-bold", startDay === 16 && endDay === 30 ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}
          >
            16-30
          </button>
          <button
            onClick={() => preset(1, totalMonthDays)}
            className={clsx("rounded-full px-3 py-1 text-xs font-bold", startDay === 1 && endDay === totalMonthDays ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}
          >
            เต็มเดือน
          </button>
        </div>

        <div className="flex items-center gap-1 text-sm">
          <span className="font-medium text-gray-500">กำหนดเอง:</span>
          <input
            type="number"
            min={1}
            max={totalMonthDays}
            value={startDay}
            onChange={(e) => setStartDay(Number(e.target.value))}
            className="w-14 rounded border border-gray-300 px-1 py-1 text-center text-sm font-bold"
          />
          <span>-</span>
          <input
            type="number"
            min={1}
            max={totalMonthDays}
            value={endDay}
            onChange={(e) => setEndDay(Number(e.target.value))}
            className="w-14 rounded border border-gray-300 px-1 py-1 text-center text-sm font-bold"
          />
        </div>
      </div>

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">ชื่อ</th>
                <th className="px-3 py-3">ประเภท</th>
                <th className="px-3 py-3 text-center">อัตรา</th>
                <th className="px-3 py-3 text-center">ทำงาน (ช่วง/เดือน)</th>
                <th className="px-3 py-3 text-center">OT (วัน)</th>
                <th className="px-3 py-3 text-right">ค่าแรงพื้นฐาน</th>
                <th className="px-3 py-3 text-right">OT พิเศษ</th>
                <th className="px-3 py-3 text-right">ค่ารถ</th>
                <th className="px-3 py-3 text-right">ค่าน้ำค่าไฟ</th>
                <th className="bg-brand-50 px-3 py-3 text-right text-brand-700">รวมจ่าย</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-6 text-center text-gray-400">
                    ไม่พบพนักงาน
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100">
                    <td className="px-4 py-2 font-bold text-gray-800">{r.name}</td>
                    <td className="px-3 py-2">
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-600">{typeShort[r.employeeType]}</span>
                    </td>
                    <td className="px-3 py-2 text-center text-gray-600">
                      {r.salary.toLocaleString()}
                      {r.employeeType === "PART_TIME" ? "/วัน" : "/ด."}
                    </td>
                    <td className="px-3 py-2 text-center font-bold text-gray-700">
                      {r.rangeWorkDays}/{r.monthlyWorkDays}
                      {r.halfDays > 0 && (
                        <span className="ml-1 rounded-full bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-700">½×{r.halfDays}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {r.otDays > 0 ? (
                        <span className="rounded-full bg-purple-100 px-2 py-0.5 font-bold text-purple-700">{r.otDays}</span>
                      ) : (
                        <span className="text-gray-300">0</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-gray-700">{r.basePay.toLocaleString()} ฿</td>
                    <td className="px-3 py-2 text-right font-medium text-purple-700">{r.otPay > 0 ? `${r.otPay.toLocaleString()} ฿` : "-"}</td>
                    <td className="px-3 py-2 text-right font-medium text-gray-700">{r.transportTotal > 0 ? `${r.transportTotal.toLocaleString()} ฿` : "-"}</td>
                    <td className="px-3 py-2 text-right font-medium">
                      {r.utilityDeduction > 0 ? <span className="text-red-600">-{r.utilityDeduction.toLocaleString()} ฿</span> : <span className="text-gray-400">-</span>}
                      {!r.utilityBillEntered && <span className="ml-1 rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-700">ยังไม่กรอกบิล</span>}
                    </td>
                    <td className="bg-brand-50 px-3 py-2 text-right font-extrabold text-brand-700">{r.totalPay.toLocaleString()} ฿</td>
                  </tr>
                ))
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-gray-300 bg-gray-50">
                  <td colSpan={9} className="px-4 py-3 text-right font-bold text-gray-700">
                    รวมทั้งหมด
                  </td>
                  <td className="bg-brand-100 px-3 py-3 text-right text-lg font-extrabold text-brand-800">{grandTotal.toLocaleString()} ฿</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
}
