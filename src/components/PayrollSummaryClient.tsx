"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";

interface Row {
  id: string;
  name: string;
  totalPay: number;
}

type Period = "period1" | "period2";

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

function SimpleTable({ title, rows, loading, accentClass }: { title: string; rows: Row[]; loading: boolean; accentClass: string }) {
  const subtotal = rows.reduce((sum, r) => sum + r.totalPay, 0);
  const sortedRows = [...rows].sort((a, b) => a.name.localeCompare(b.name, "th"));
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className={clsx("px-4 py-3 text-sm font-extrabold text-white", accentClass)}>{title}</div>
      {loading ? (
        <p className="px-4 py-6 text-center text-gray-400">กำลังโหลด...</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-2">ชื่อ</th>
              <th className="px-4 py-2 text-right">รวมจ่าย</th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.length === 0 ? (
              <tr>
                <td colSpan={2} className="px-4 py-6 text-center text-gray-400">
                  ไม่พบพนักงาน
                </td>
              </tr>
            ) : (
              sortedRows.map((r) => (
                <tr key={r.id} className="border-t border-gray-100">
                  <td className="px-4 py-2 text-gray-700">{r.name}</td>
                  <td className="px-4 py-2 text-right font-medium text-gray-700">{r.totalPay.toLocaleString()} ฿</td>
                </tr>
              ))
            )}
          </tbody>
          {sortedRows.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-gray-300 bg-gray-50">
                <td className="px-4 py-3 text-right font-bold text-gray-700">รวม</td>
                <td className="bg-brand-50 px-4 py-3 text-right text-base font-extrabold text-brand-700">{subtotal.toLocaleString()} ฿</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}
    </div>
  );
}

export default function PayrollSummaryClient({
  canViewBranch,
  canViewFactory,
  canViewOffice,
}: {
  canViewBranch: boolean;
  canViewFactory: boolean;
  canViewOffice: boolean;
}) {
  const [month, setMonth] = useState(currentMonth());
  const [period, setPeriod] = useState<Period>("period1");
  const [branchRows, setBranchRows] = useState<Row[]>([]);
  const [factoryRows, setFactoryRows] = useState<Row[]>([]);
  const [officeRows, setOfficeRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const totalMonthDays = daysInMonth(month);
  const branchPeriodType = period === "period1" ? "BRANCH_PERIOD_1" : "BRANCH_PERIOD_2";
  const factoryStart = period === "period1" ? 1 : 16;
  const factoryEnd = period === "period1" ? 15 : totalMonthDays;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [branchRes, factoryRes, officeRes] = await Promise.all([
        canViewBranch ? fetch(`/api/payroll?periodType=${branchPeriodType}&month=${month}`) : null,
        canViewFactory
          ? fetch(`/api/factory/payroll?start=${month}-${pad(factoryStart)}&end=${month}-${pad(factoryEnd)}`)
          : null,
        // OFFICE has no period1/period2 concept — always the whole month,
        // independent of the branch/factory period toggle above.
        canViewOffice ? fetch(`/api/office/payroll?month=${month}`) : null,
      ]);
      if (branchRes) {
        const data = await branchRes.json();
        if (branchRes.ok) setBranchRows(data.rows.map((r: Row) => ({ id: r.id, name: r.name, totalPay: r.totalPay })));
        else setError(data.error ?? "โหลดข้อมูลเงินเดือนสาขาไม่สำเร็จ");
      }
      if (factoryRes) {
        const data = await factoryRes.json();
        if (factoryRes.ok) setFactoryRows(data.rows.map((r: Row) => ({ id: r.id, name: r.name, totalPay: r.totalPay })));
        else setError((prev) => prev ?? data.error ?? "โหลดข้อมูลเงินเดือนโรงงานไม่สำเร็จ");
      }
      if (officeRes) {
        const data = await officeRes.json();
        if (officeRes.ok) setOfficeRows(data.rows.map((r: Row) => ({ id: r.id, name: r.name, totalPay: r.totalPay })));
        else setError((prev) => prev ?? data.error ?? "โหลดข้อมูลเงินเดือนออฟฟิสไม่สำเร็จ");
      }
    } finally {
      setLoading(false);
    }
  }, [month, branchPeriodType, factoryStart, factoryEnd, canViewBranch, canViewFactory, canViewOffice]);

  useEffect(() => {
    load();
  }, [load]);

  const branchTotal = branchRows.reduce((sum, r) => sum + r.totalPay, 0);
  const factoryTotal = factoryRows.reduce((sum, r) => sum + r.totalPay, 0);
  const officeTotal = officeRows.reduce((sum, r) => sum + r.totalPay, 0);
  const grandTotal = branchTotal + factoryTotal + officeTotal;

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">สรุปเงินเดือนรวม</h1>
      <p className="mb-4 text-sm text-gray-500">
        รวมยอดจ่ายเงินเดือนพนักงานสาขาและโรงงานในงวดเดียวกัน — ไม่รวม PT รายสัปดาห์ (ดูแยกได้ที่หน้า &quot;เงินเดือน PT&quot;)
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

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-gray-400">ยอดรวมสาขา</p>
          <p className="mt-1 text-2xl font-extrabold text-gray-800">{branchTotal.toLocaleString()} ฿</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-gray-400">ยอดรวมโรงงาน</p>
          <p className="mt-1 text-2xl font-extrabold text-gray-800">{factoryTotal.toLocaleString()} ฿</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-gray-400">ยอดรวมออฟฟิส</p>
          <p className="mt-1 text-2xl font-extrabold text-gray-800">{officeTotal.toLocaleString()} ฿</p>
        </div>
        <div className="rounded-2xl border-2 border-brand-200 bg-brand-50 p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-600">ยอดรวมทั้งหมด</p>
          <p className="mt-1 text-2xl font-extrabold text-brand-700">{grandTotal.toLocaleString()} ฿</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {canViewBranch && <SimpleTable title="พนักงานสาขา" rows={branchRows} loading={loading} accentClass="bg-brand-600" />}
        {canViewFactory && <SimpleTable title="พนักงานโรงงาน" rows={factoryRows} loading={loading} accentClass="bg-teal-600" />}
        {canViewOffice && <SimpleTable title="พนักงานออฟฟิส (รวมทั้งเดือน)" rows={officeRows} loading={loading} accentClass="bg-amber-600" />}
      </div>
    </div>
  );
}
