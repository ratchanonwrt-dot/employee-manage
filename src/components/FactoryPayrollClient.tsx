"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import ClosePeriodButton from "@/components/ClosePeriodButton";
import ReopenPeriodButton from "@/components/ReopenPeriodButton";
import AdvanceCell from "@/components/AdvanceCell";
import { formatDateTime } from "@/lib/dateFormat";
import { splitPayrollDeductions } from "@/lib/payrollDeductionDisplay";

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
  leaveDays: number;
  otHours: number;
  basePay: number;
  otPay: number;
  holidayPay: number;
  transportPay: number;
  otherIncomeAmount: number;
  adjustmentDeduction: number;
  advanceAmount: number;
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

type SortKey =
  | "name"
  | "workDays"
  | "otHours"
  | "basePay"
  | "otPay"
  | "holidayPay"
  | "transport"
  | "otherIncome"
  | "deduction"
  | "utility"
  | "socialSecurity"
  | "withholdingTax"
  | "totalPay";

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
    case "deduction":
      return splitPayrollDeductions(r.adjustmentDeduction, r.advanceAmount ?? 0).otherDeduction;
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

type Period = "period1" | "period2";

export default function FactoryPayrollClient({
  canClose,
  canEditAdvance,
  canReopen,
}: {
  canClose: boolean;
  canEditAdvance: boolean;
  canReopen: boolean;
}) {
  // A link from /payroll/summary's "ยังไม่ปิด" badge carries ?month=&period= so
  // this page lands directly on the period that needs closing.
  const searchParams = useSearchParams();
  const initialPeriod = searchParams.get("period");
  const [month, setMonth] = useState(searchParams.get("month") || currentMonth());
  const [period, setPeriod] = useState<Period>(initialPeriod === "2" ? "period2" : "period1");
  const [rows, setRows] = useState<PayrollRow[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [closed, setClosed] = useState(false);
  const [payrollRunId, setPayrollRunId] = useState<string | null>(null);
  const [closedAt, setClosedAt] = useState<string | null>(null);
  const [closedByName, setClosedByName] = useState<string | null>(null);
  const [unapprovedAdjustmentCount, setUnapprovedAdjustmentCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const periodType = period === "period1" ? "FACTORY_PERIOD_1" : "FACTORY_PERIOD_2";
  const totalMonthDays = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const rangeEnd = period === "period1" ? `${month}-15` : `${month}-${String(totalMonthDays).padStart(2, "0")}`;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/factory/payroll?periodType=${periodType}&month=${month}`);
    const data = await res.json();
    if (res.ok) {
      setRows(data.rows);
      setClosed(data.closed ?? false);
      setPayrollRunId(data.payrollRunId ?? null);
      setClosedAt(data.closedAt ?? null);
      setClosedByName(data.closedByName ?? null);
      setUnapprovedAdjustmentCount(data.unapprovedAdjustmentCount ?? 0);
    } else {
      setError(data.error ?? "โหลดข้อมูลไม่สำเร็จ");
      setRows([]);
    }
    setLoading(false);
  }, [periodType, month]);

  useEffect(() => {
    load();
  }, [load]);

  // กรองด้วย id เพื่อไม่ให้คนชื่อซ้ำปะปนกัน และไม่เปลี่ยนข้อมูลทั้งงวดที่ใช้ปิดรอบ
  const visibleRows = selectedEmployeeId ? rows.filter((r) => r.id === selectedEmployeeId) : rows;
  const employeeOptions = [...rows].sort((a, b) => a.name.localeCompare(b.name, "th"));
  const grandTotal = visibleRows.reduce((sum, r) => sum + r.totalPay, 0);

  const sortedRows = [...visibleRows].sort((a, b) => {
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
        ขาด/ลา/สายและรายหักอื่นบันทึกที่หน้า &quot;OT/ขาด/ลา/เบิก&quot; ส่วนเบิกเงินล่วงหน้ากรอกในคอลัมน์ &quot;เบิกเงินล่วงหน้า&quot; แยกจากรายหักอื่น ระบบหักตามงวดที่ตรงกับวันที่บันทึก
        <br />
        <span className="text-brand-600">OT และค่าน้ำค่าไฟห้อง (เฉพาะห้องนอกโรงงาน) จ่าย/หักรวมครั้งเดียวเฉพาะงวดที่ 2 (16-สิ้นเดือน) เท่านั้น</span> — ประกันสังคมตั้งแต่ ต.ค. 69 คิดอัตโนมัติ แบ่งหัก 2 งวด: งวด 1 หัก 5% ของค่าจ้างงวด 1 (สูงสุด 438), งวด 2 หักส่วนที่เหลือให้ครบ 5% ของค่าจ้างทั้งเดือน (หักขาด/ลา/สายแล้ว) สูงสุด 875 — งวดที่ 1 (1-15) จะไม่มียอด OT/ค่าน้ำค่าไฟ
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
          <button onClick={() => setPeriod("period1")} className={clsx("rounded-full px-4 py-2 text-sm font-bold", period === "period1" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}>
            งวดที่ 1 (1-15) จ่าย 20
          </button>
          <button onClick={() => setPeriod("period2")} className={clsx("rounded-full px-4 py-2 text-sm font-bold", period === "period2" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}>
            งวดที่ 2 (16-สิ้นเดือน) จ่าย 5 เดือนถัดไป
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4">
        {closed ? (
          <>
            <span className="rounded-full bg-gray-200 px-4 py-2 text-sm font-extrabold text-gray-700">
              🔒 ปิดรอบแล้วเมื่อ {formatDateTime(closedAt)} โดย {closedByName}
            </span>
            {canReopen && payrollRunId && (
              <ReopenPeriodButton payrollRunId={payrollRunId} endpoint="/api/factory/periods" onReopened={load} />
            )}
          </>
        ) : (
          <>
            <span className={clsx("rounded-full px-4 py-2 text-sm font-extrabold text-white", unapprovedAdjustmentCount === 0 ? "bg-green-500" : "bg-orange-500")}>
              {unapprovedAdjustmentCount === 0 ? "✅ Approve ครบแล้ว" : `⏳ รอ Approve ${unapprovedAdjustmentCount} รายการ`}
            </span>
            {unapprovedAdjustmentCount > 0 && (
              <a href="/approvals?tab=factory-adjustments" className="rounded-full bg-orange-600 px-3 py-1.5 text-xs font-bold text-white">
                ไป Approve OT/ขาด/ลา →
              </a>
            )}
            {canClose && (
              <ClosePeriodButton
                periodType={periodType}
                month={month}
                endpoint="/api/factory/periods"
                disabled={unapprovedAdjustmentCount > 0}
                disabledReason={unapprovedAdjustmentCount > 0 ? "ต้อง Approve OT/ขาด/ลา ให้ครบก่อนถึงจะปิดรอบได้" : undefined}
                confirmLabel={period === "period1" ? "งวดที่ 1 โรงงาน" : "งวดที่ 2 โรงงาน"}
                onClosed={load}
              />
            )}
          </>
        )}
        {closed && payrollRunId && canClose && (
          <a
            href={`/api/payroll/periods/${payrollRunId}/export`}
            className="rounded-full bg-brand-600 px-4 py-2 text-sm font-extrabold text-white shadow-sm hover:bg-brand-700"
            title="รายชื่อโอนเงิน พร้อมธนาคาร เลขบัญชี ชื่อบัญชี และยอดโอน"
          >
            ⬇️ Export Excel ส่งบัญชี (ไฟล์โอน)
          </a>
        )}
        {closed && payrollRunId && (
          <a
            href={`/print/payslips/${payrollRunId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full bg-brand-600 px-4 py-2 text-sm font-extrabold text-white shadow-sm hover:bg-brand-700"
          >
            📄 ดาวน์โหลดสลิปเงินเดือน (PDF)
          </a>
        )}
        {closed && payrollRunId && (
          <a
            href={`/api/payroll/periods/${payrollRunId}/payslips-export`}
            className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700"
            title="Excel แจกแจงเงินเดือน รายได้ และรายหักทุกรายการ แยกรายคน"
          >
            📊 Excel แจกแจงรายได้-รายหัก
          </a>
        )}
      </div>

      <div className="mb-4 rounded-2xl border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="factory-payroll-employee" className="text-sm font-bold text-gray-700">ดูรายบุคคล</label>
          <select
            id="factory-payroll-employee"
            value={selectedEmployeeId}
            onChange={(e) => setSelectedEmployeeId(e.target.value)}
            disabled={loading}
            className="w-full min-w-0 rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none disabled:opacity-50 sm:w-auto sm:min-w-64"
          >
            <option value="">พนักงานทั้งหมด</option>
            {selectedEmployeeId && !rows.some((r) => r.id === selectedEmployeeId) && (
              <option value={selectedEmployeeId}>พนักงานที่เลือกไม่มีรายการในงวดนี้</option>
            )}
            {employeeOptions.map((r) => (
              <option key={r.id} value={r.id}>{r.name}{r.position ? ` · ${positionLabel[r.position]}` : ""}</option>
            ))}
          </select>
          <button type="button" onClick={() => setSelectedEmployeeId("")} disabled={!selectedEmployeeId || loading} className="rounded-full bg-gray-100 px-4 py-2 text-sm font-bold text-gray-700 hover:bg-gray-200 disabled:opacity-50">
            แสดงทั้งหมด
          </button>
          {!loading && <span className="text-xs text-gray-500" aria-live="polite">แสดง {visibleRows.length} จาก {rows.length} คน</span>}
        </div>
        <p className="mt-2 text-xs text-gray-500">ตัวกรองใช้กับตารางด้านล่างเท่านั้น การปิดรอบและไฟล์ส่งออกยังเป็นข้อมูลทั้งงวด</p>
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
                <SortableHeader label="หัก (ขาด/ลา/สาย/อื่นๆ)" sortKeyFor="deduction" className="px-3 py-3 text-right" />
                <th className="px-3 py-3 text-right">เบิกเงินล่วงหน้า</th>
                <SortableHeader label="ค่าน้ำค่าไฟ" sortKeyFor="utility" className="px-3 py-3 text-right" />
                <SortableHeader label="ประกันสังคม" sortKeyFor="socialSecurity" className="px-3 py-3 text-right" />
                <SortableHeader label="หัก 3%" sortKeyFor="withholdingTax" className="px-3 py-3 text-right" />
                <SortableHeader label="รวมจ่าย" sortKeyFor="totalPay" className="bg-brand-50 px-3 py-3 text-right text-brand-700" />
              </tr>
            </thead>
            <tbody>
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={15} className="px-4 py-6 text-center text-gray-400">
                    {selectedEmployeeId ? "ไม่พบพนักงานที่เลือกในงวดนี้" : "ไม่พบพนักงานโรงงาน"}
                  </td>
                </tr>
              ) : (
                sortedRows.map((r) => {
                  const { advanceAmount, otherDeduction } = splitPayrollDeductions(r.adjustmentDeduction, r.advanceAmount ?? 0);
                  return (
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
                      {r.leaveDays > 0 && (
                        <span className="ml-1 rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700" title="จำนวนครั้งที่บันทึกลา">
                          ลา×{r.leaveDays}
                        </span>
                      )}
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
                      {otherDeduction > 0 ? <span className="text-red-600">-{otherDeduction.toLocaleString()} ฿</span> : <span className="text-gray-400">-</span>}
                    </td>
                    <td className="px-3 py-2 text-right font-medium">
                      <AdvanceCell
                        category="factory"
                        employeeId={r.id}
                        rangeEnd={rangeEnd}
                        amount={advanceAmount}
                        editable={canEditAdvance && !closed}
                        onSaved={load}
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-medium">
                      {r.utilityDeduction > 0 ? <span className="text-red-600">-{r.utilityDeduction.toLocaleString()} ฿</span> : <span className="text-gray-400">0 ฿</span>}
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
                  );
                })
              )}
            </tbody>
            {visibleRows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-gray-300 bg-gray-50">
                  <td colSpan={14} className="px-4 py-3 text-right font-bold text-gray-700">
                    {selectedEmployeeId ? "รวมเฉพาะพนักงานที่เลือก" : "รวมทั้งหมด"}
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
