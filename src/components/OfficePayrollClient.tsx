"use client";

import { useCallback, useEffect, useState } from "react";
import ClosePeriodButton from "@/components/ClosePeriodButton";
import ReopenPeriodButton from "@/components/ReopenPeriodButton";
import AdvanceCell from "@/components/AdvanceCell";

interface PayrollRow {
  id: string;
  name: string;
  position: string | null;
  salary: number;
  paidCalendarDays: number;
  leaveDays: number;
  basePay: number;
  otPay: number;
  holidayPay: number;
  transportPay: number;
  otherIncomeAmount: number;
  adjustmentDeduction: number;
  advanceAmount: number;
  tiktokCommission: number;
  socialSecurityDeduction: number;
  withholdingTax: number;
  totalPay: number;
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function formatPayDate(payDate: string) {
  const d = new Date(`${payDate}T00:00:00.000Z`);
  return d.toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

type SortKey = "name" | "workDays" | "basePay" | "otPay" | "totalPay";

function sortValue(r: PayrollRow, key: SortKey): number | string {
  switch (key) {
    case "name":
      return r.name;
    case "workDays":
      return r.paidCalendarDays;
    case "basePay":
      return r.basePay;
    case "otPay":
      return r.otPay;
    case "totalPay":
      return r.totalPay;
  }
}

export default function OfficePayrollClient({ canClose, canReopen, canEditAdvance }: { canClose: boolean; canReopen: boolean; canEditAdvance: boolean }) {
  const [month, setMonth] = useState(currentMonth());
  const [payDate, setPayDate] = useState<string | null>(null);
  const [rows, setRows] = useState<PayrollRow[]>([]);
  const [closed, setClosed] = useState(false);
  const [payrollRunId, setPayrollRunId] = useState<string | null>(null);
  const [closedAt, setClosedAt] = useState<string | null>(null);
  const [closedByName, setClosedByName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/office/payroll?month=${month}`);
    const data = await res.json();
    if (res.ok) {
      setRows(data.rows);
      setPayDate(data.payDate);
      setClosed(data.closed ?? false);
      setPayrollRunId(data.payrollRunId ?? null);
      setClosedAt(data.closedAt ?? null);
      setClosedByName(data.closedByName ?? null);
    } else {
      setError(data.error ?? "โหลดข้อมูลไม่สำเร็จ");
      setRows([]);
    }
    setLoading(false);
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  const grandTotal = rows.reduce((sum, r) => sum + r.totalPay, 0);
  // OFFICE pays the whole month at once, so an advance always belongs to the
  // month's last day.
  const monthEnd = `${month}-${String(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()).padStart(2, "0")}`;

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
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">เงินเดือนพนักงานออฟฟิส</h1>
      <p className="mb-4 text-sm text-gray-500">
        จ่ายเดือนละครั้งเต็มเดือน หักประกันสังคมตามยอดที่ตั้งไว้ในข้อมูลพนักงาน — พนักงาน Freelance หักภาษี ณ ที่จ่าย 3% เพิ่มให้อัตโนมัติ —
        บันทึก OT/ลา ได้ที่หน้า &quot;OT/ลา&quot; แก้ไขประกันสังคม/รายได้อื่นๆ ได้ที่ข้อมูลพนักงาน — ค่าคอม TikTok ที่ approve แล้วภายในเดือนนี้รวมเข้ามาให้อัตโนมัติ
        {payDate && (
          <>
            {" "}
            <span className="text-brand-600">จ่ายวันที่ {formatPayDate(payDate)}</span>
          </>
        )}
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">เดือน</label>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none"
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4">
        {closed ? (
          <>
            <span className="rounded-full bg-gray-200 px-4 py-2 text-sm font-extrabold text-gray-700">
              🔒 ปิดรอบแล้วเมื่อ {closedAt ? new Date(closedAt).toLocaleString("th-TH") : ""} โดย {closedByName}
            </span>
            {canReopen && payrollRunId && <ReopenPeriodButton payrollRunId={payrollRunId} endpoint="/api/office/periods" onReopened={load} />}
          </>
        ) : (
          canClose && (
            <ClosePeriodButton
              periodType="OFFICE_MONTHLY"
              month={month}
              endpoint="/api/office/periods"
              confirmLabel="เงินเดือนออฟฟิส"
              onClosed={load}
            />
          )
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
                <SortableHeader label="ค่าแรงพื้นฐาน" sortKeyFor="basePay" className="px-3 py-3 text-right" />
                <SortableHeader label="OT" sortKeyFor="otPay" className="px-3 py-3 text-right" />
                <th className="px-3 py-3 text-right">ค่าทำงานวันหยุด</th>
                <th className="px-3 py-3 text-right">ค่ารถ</th>
                <th className="px-3 py-3 text-right">รายได้อื่นๆ</th>
                <th className="px-3 py-3 text-right">ค่าคอม TikTok</th>
                <th className="px-3 py-3 text-right">หัก ลา/ขาด/อื่นๆ</th>
                <th className="px-3 py-3 text-right">หักประกันสังคม</th>
                <th className="px-3 py-3 text-right">เงินเดือนล่วงหน้า</th>
                <th className="px-3 py-3 text-right">หัก 3%</th>
                <SortableHeader label="รวมจ่าย" sortKeyFor="totalPay" className="bg-brand-50 px-3 py-3 text-right text-brand-700" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="px-4 py-6 text-center text-gray-400">
                    ไม่พบพนักงานออฟฟิส
                  </td>
                </tr>
              ) : (
                sortedRows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100">
                    <td className="px-4 py-2 font-bold text-gray-800">{r.name}</td>
                    <td className="px-3 py-2">
                      {r.position ? <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-600">{r.position}</span> : <span className="text-gray-300">-</span>}
                    </td>
                    <td className="px-3 py-2 text-center font-bold text-gray-700">
                      {r.paidCalendarDays}/30
                      {r.leaveDays > 0 && (
                        <span className="ml-1 rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700" title="จำนวนครั้งที่บันทึกลา">
                          ลา×{r.leaveDays}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-gray-700">{r.basePay.toLocaleString()} ฿</td>
                    <td className="px-3 py-2 text-right font-medium text-purple-700">{r.otPay > 0 ? `${r.otPay.toLocaleString()} ฿` : "-"}</td>
                    <td className="px-3 py-2 text-right font-medium text-emerald-700">{r.holidayPay > 0 ? `+${r.holidayPay.toLocaleString()} ฿` : "-"}</td>
                    <td className="px-3 py-2 text-right font-medium text-teal-700">{r.transportPay > 0 ? `+${r.transportPay.toLocaleString()} ฿` : "-"}</td>
                    <td className="px-3 py-2 text-right font-medium text-green-700">{r.otherIncomeAmount > 0 ? `+${r.otherIncomeAmount.toLocaleString()} ฿` : "-"}</td>
                    <td className="px-3 py-2 text-right font-medium text-violet-700">{r.tiktokCommission > 0 ? `+${r.tiktokCommission.toLocaleString()} ฿` : "-"}</td>
                    <td className="px-3 py-2 text-right font-medium text-red-600">{r.adjustmentDeduction > 0 ? `-${r.adjustmentDeduction.toLocaleString()} ฿` : "-"}</td>
                    <td className="px-3 py-2 text-right font-medium text-red-600">{r.socialSecurityDeduction > 0 ? `-${r.socialSecurityDeduction.toLocaleString()} ฿` : "-"}</td>
                    <td className="px-3 py-2 text-right font-medium">
                      <AdvanceCell
                        category="office"
                        employeeId={r.id}
                        rangeEnd={monthEnd}
                        amount={r.advanceAmount ?? 0}
                        editable={canEditAdvance && !closed}
                        onSaved={load}
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-red-600">{r.withholdingTax > 0 ? `-${r.withholdingTax.toLocaleString()} ฿` : "-"}</td>
                    <td className="bg-brand-50 px-3 py-2 text-right font-extrabold text-brand-700">{r.totalPay.toLocaleString()} ฿</td>
                  </tr>
                ))
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-gray-300 bg-gray-50">
                  <td colSpan={13} className="px-4 py-3 text-right font-bold text-gray-700">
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
