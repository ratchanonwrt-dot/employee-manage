"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";

type Position = "PACKING" | "MACHINE" | "STOCK" | "RECIPE" | "OFFICER";

interface PayrollRow {
  id: string;
  name: string;
  position: Position | null;
  salary: number;
  monthlyWorkDays: number;
  rangeWorkDays: number;
  rangeOffDays: number;
  paidCalendarDays: number;
  otHours: number;
  basePay: number;
  otPay: number;
  holidayPay: number;
  transportPay: number;
  otherIncomeAmount: number;
  utilityDeduction: number;
  utilityBillEntered: boolean;
  socialSecurityDeduction: number;
  withholdingTax: number;
  totalPay: number;
}

const positionLabel: Record<Position, string> = {
  PACKING: "Packing",
  MACHINE: "Machine",
  STOCK: "Stock",
  RECIPE: "Recipe",
  OFFICER: "Officer",
};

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

type SortKey = "name" | "workDays" | "otHours" | "basePay" | "otPay" | "holidayPay" | "transport" | "otherIncome" | "utility" | "socialSecurity" | "withholdingTax" | "totalPay";

function sortValue(r: PayrollRow, key: SortKey): number | string {
  switch (key) {
    case "name":
      return r.name;
    case "workDays":
      return r.paidCalendarDays;
    case "otHours":
      return r.otHours;
    case "basePay":
      return r.basePay;
    case "otPay":
      return r.otPay;
    case "holidayPay":
      return r.holidayPay;
    case "transport":
      return r.transportPay;
    case "otherIncome":
      return r.otherIncomeAmount;
    case "utility":
      return r.utilityDeduction;
    case "socialSecurity":
      return r.socialSecurityDeduction;
    case "withholdingTax":
      return r.withholdingTax;
    case "totalPay":
      return r.totalPay;
  }
}

export default function FactoryPayrollPage() {
  const [month, setMonth] = useState(currentMonth());
  const [startDay, setStartDay] = useState(1);
  const [endDay, setEndDay] = useState(7);
  const [rows, setRows] = useState<PayrollRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const totalMonthDays = daysInMonth(month);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const start = `${month}-${pad(startDay)}`;
    const end = `${month}-${pad(Math.min(endDay, totalMonthDays))}`;
    const res = await fetch(`/api/factory/payroll?start=${start}&end=${end}`);
    const data = await res.json();
    if (res.ok) {
      setRows(data.rows);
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

  const sortedRows = [...rows].sort((a, b) => {
    const va = sortValue(a, sortKey);
    const vb = sortValue(b, sortKey);
    const cmp = typeof va === "string" && typeof vb === "string" ? va.localeCompare(vb, "th") : (va as number) - (vb as number);
    return sortDir === "asc" ? cmp : -cmp;
  });

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  function SortableHeader({ label, sortKeyFor, className }: { label: string; sortKeyFor: SortKey; className: string }) {
    const active = sortKey === sortKeyFor;
    return (
      <th className={className}>
        <button onClick={() => toggleSort(sortKeyFor)} className="inline-flex items-center gap-1 hover:text-gray-800">
          {label}
          <span className={active ? "text-brand-600" : "text-gray-300"}>{active ? (sortDir === "asc" ? "▲" : "▼") : "▲▼"}</span>
        </button>
      </th>
    );
  }

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">เงินเดือนพนักงานโรงงาน</h1>
      <p className="mb-4 text-sm text-gray-500">
        ทุกคนคิดว่าทำงานเต็มเดือนเป็นค่าเริ่มต้น หารเต็มเดือน 30 วันเสมอ — ถ้ามีใครลาออก/พึ่งเข้างานไม่เต็มเดือน ให้ไปกรอกที่หน้า &quot;เริ่มงาน/ลาออกไม่เต็มเดือน&quot;
        ถ้าหยุดเกินวันหยุดปกติ/เบิกเงินล่วงหน้า ให้บันทึกที่หน้า &quot;OT/ขาด/ลา/เบิก&quot; ระบบจะหักให้อัตโนมัติในงวดที่ตรงกับวันที่บันทึก (งวด 1-15 จ่าย 20 นี้เลย)
        <br />
        <span className="text-brand-600">OT และค่าน้ำค่าไฟห้อง (เฉพาะห้องนอกโรงงาน) จ่าย/หักรวมครั้งเดียวตอนงวดสิ้นเดือน (16 เป็นต้นไป) เท่านั้น</span> — งวด 1-15/1-7 จะไม่มียอด OT หรือยอดหักค่าน้ำค่าไฟ
        <br />
        <span className="text-emerald-600">ค่าทำงานวันหยุดจ่ายทุกงวดตามวันที่บันทึก ไม่รอสิ้นเดือนเหมือน OT</span>
        <br />
        ค่ารถเบิกล่วงหน้า/เบิกคืน และเงินได้อื่นๆ บันทึกได้ที่หน้า &quot;OT/ขาด/ลา/เบิก&quot; เช่นกัน — บวกเข้าตามงวดที่ตรงกับวันที่บันทึก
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
          <button onClick={() => preset(1, 7)} className={clsx("rounded-full px-3 py-1 text-xs font-bold", startDay === 1 && endDay === 7 ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}>
            1-7
          </button>
          <button onClick={() => preset(1, 15)} className={clsx("rounded-full px-3 py-1 text-xs font-bold", startDay === 1 && endDay === 15 ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}>
            1-15
          </button>
          <button onClick={() => preset(16, 30)} className={clsx("rounded-full px-3 py-1 text-xs font-bold", startDay === 16 && endDay === 30 ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}>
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
                <SortableHeader label="ชื่อ" sortKeyFor="name" className="px-4 py-3" />
                <th className="px-3 py-3">ตำแหน่ง</th>
                <SortableHeader label="จ่ายตามวัน (/30)" sortKeyFor="workDays" className="px-3 py-3 text-center" />
                <SortableHeader label="OT (ชม.)" sortKeyFor="otHours" className="px-3 py-3 text-center" />
                <SortableHeader label="ค่าแรงพื้นฐาน" sortKeyFor="basePay" className="px-3 py-3 text-right" />
                <SortableHeader label="OT พิเศษ" sortKeyFor="otPay" className="px-3 py-3 text-right" />
                <SortableHeader label="ค่าวันหยุด" sortKeyFor="holidayPay" className="px-3 py-3 text-right" />
                <SortableHeader label="ค่ารถ" sortKeyFor="transport" className="px-3 py-3 text-right" />
                <SortableHeader label="อื่นๆ" sortKeyFor="otherIncome" className="px-3 py-3 text-right" />
                <SortableHeader label="ค่าน้ำค่าไฟ" sortKeyFor="utility" className="px-3 py-3 text-right" />
                <SortableHeader label="ประกันสังคม" sortKeyFor="socialSecurity" className="px-3 py-3 text-right" />
                <SortableHeader label="หัก 3%" sortKeyFor="withholdingTax" className="px-3 py-3 text-right" />
                <SortableHeader label="รวมจ่าย" sortKeyFor="totalPay" className="bg-brand-50 px-3 py-3 text-right text-brand-700" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="px-4 py-6 text-center text-gray-400">
                    ไม่พบพนักงานโรงงาน
                  </td>
                </tr>
              ) : (
                sortedRows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100">
                    <td className="px-4 py-2 font-bold text-gray-800">{r.name}</td>
                    <td className="px-3 py-2">
                      {r.position ? (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-600">{positionLabel[r.position]}</span>
                      ) : (
                        <span className="text-gray-300">-</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-center font-bold text-gray-700">
                      {r.paidCalendarDays}/30
                      <span
                        className="ml-1 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-500"
                        title="วันที่บันทึกเวลาทำงานจริง (ข้อมูลอ้างอิง ไม่ใช้คิดเงิน)"
                      >
                        ตามบันทึก {r.rangeWorkDays}/{r.monthlyWorkDays}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-center">
                      {r.otHours > 0 ? <span className="rounded-full bg-purple-100 px-2 py-0.5 font-bold text-purple-700">{r.otHours}</span> : <span className="text-gray-300">0</span>}
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-gray-700">{r.basePay.toLocaleString()} ฿</td>
                    <td className="px-3 py-2 text-right font-medium text-purple-700">{r.otPay > 0 ? `${r.otPay.toLocaleString()} ฿` : "-"}</td>
                    <td className="px-3 py-2 text-right font-medium text-emerald-700">{r.holidayPay > 0 ? `${r.holidayPay.toLocaleString()} ฿` : "-"}</td>
                    <td className="px-3 py-2 text-right font-medium text-emerald-700">{r.transportPay > 0 ? `${r.transportPay.toLocaleString()} ฿` : "-"}</td>
                    <td className="px-3 py-2 text-right font-medium text-emerald-700">{r.otherIncomeAmount > 0 ? `${r.otherIncomeAmount.toLocaleString()} ฿` : "-"}</td>
                    <td className="px-3 py-2 text-right font-medium">
                      {r.utilityDeduction > 0 ? <span className="text-red-600">-{r.utilityDeduction.toLocaleString()} ฿</span> : <span className="text-gray-400">-</span>}
                      {!r.utilityBillEntered && <span className="ml-1 rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-700">ยังไม่กรอกบิล</span>}
                    </td>
                    <td className="px-3 py-2 text-right font-medium">
                      {r.socialSecurityDeduction > 0 ? <span className="text-red-600">-{r.socialSecurityDeduction.toLocaleString()} ฿</span> : <span className="text-gray-400">-</span>}
                    </td>
                    <td className="px-3 py-2 text-right font-medium">
                      {r.withholdingTax > 0 ? <span className="text-red-600">-{r.withholdingTax.toLocaleString()} ฿</span> : <span className="text-gray-400">-</span>}
                    </td>
                    <td className="bg-brand-50 px-3 py-2 text-right font-extrabold text-brand-700">{r.totalPay.toLocaleString()} ฿</td>
                  </tr>
                ))
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-gray-300 bg-gray-50">
                  <td colSpan={12} className="px-4 py-3 text-right font-bold text-gray-700">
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
