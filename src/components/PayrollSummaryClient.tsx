"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import { PAYMENT_CHANNEL_LABEL, OWN_ACCOUNT_LABEL } from "@/lib/paymentChannel";
import type { PaymentChannel } from "@prisma/client";

interface Row {
  id: string;
  name: string;
  totalPay: number;
  // Only branch/factory rows carry this — office and PT aren't in scope for
  // the transfer-by-channel breakdown below.
  paymentChannel?: PaymentChannel;
}

type Period = "period1" | "period2";

// บัญชีที่ต้องโอนเข้าจริงของแต่ละคน (จาก /api/payroll/bank-directory — ดู bankDirectory.ts)
interface PayTo {
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  channelLabel: string | null;
  missing: boolean;
}
type Accounts = Record<string, PayTo>;

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}
/** งวด 2 (16-สิ้นเดือน) pays on the 5th of the FOLLOWING month, so the first
 * few days of a new month are when last month's period 2 is actually being
 * closed and exported — defaulting to "this calendar month, period 1" right
 * then would land on a page with nothing closed yet, looking like a bug. */
function defaultMonthAndPeriod(): { month: string; period: Period } {
  const now = new Date();
  if (now.getDate() <= 5) {
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return { month: `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, "0")}`, period: "period2" };
  }
  return { month: currentMonth(), period: "period1" };
}
function sumRows(rows: Row[]) {
  return rows.reduce((sum, r) => sum + r.totalPay, 0);
}
function mondaysInMonth(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const last = new Date(Date.UTC(y, m, 0));
  const mondays: string[] = [];
  for (let d = first; d <= last; d = new Date(d.getTime() + 86400000)) {
    if (d.getUTCDay() === 1) mondays.push(d.toISOString().slice(0, 10));
  }
  return mondays;
}
/** PT cuts off every Sunday and pays the following Monday — a "month's cost"
 * here means whichever weeks actually get TRANSFERRED within that month, not
 * whichever weeks start in it. So: find every Monday (a payday) landing in
 * this month, then step back 7 days to get that payday's week-start param. */
function ptWeekStartsPaidInMonth(month: string): string[] {
  return mondaysInMonth(month).map((payDateStr) => {
    const payDate = new Date(`${payDateStr}T00:00:00.000Z`);
    return new Date(payDate.getTime() - 7 * 86400000).toISOString().slice(0, 10);
  });
}

function SimpleTable({ title, rows, loading, accentClass, accounts }: { title: string; rows: Row[]; loading: boolean; accentClass: string; accounts: Accounts | null }) {
  // ไม่มีสิทธิ์ดูเลขบัญชี (accounts = null) -> ตารางแบบเดิม ชื่อ + ยอด
  const showBank = accounts != null;
  const colCount = showBank ? 5 : 2;
  const subtotal = sumRows(rows);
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
              {showBank && (
                <>
                  <th className="px-3 py-2">ธนาคาร</th>
                  <th className="px-3 py-2">เลขบัญชี</th>
                  <th className="px-3 py-2">ชื่อบัญชี</th>
                </>
              )}
              <th className="px-4 py-2 text-right">รวมจ่าย</th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="px-4 py-6 text-center text-gray-400">
                  ไม่พบพนักงาน
                </td>
              </tr>
            ) : (
              sortedRows.map((r) => (
                <tr key={r.id} className="border-t border-gray-100">
                  <td className="px-4 py-2 text-gray-700">{r.name}</td>
                  {showBank && <BankCells payTo={accounts[r.id]} />}
                  <td className="px-4 py-2 text-right font-medium text-gray-700">{r.totalPay.toLocaleString()} ฿</td>
                </tr>
              ))
            )}
          </tbody>
          {sortedRows.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-gray-300 bg-gray-50">
                <td colSpan={colCount - 1} className="px-4 py-3 text-right font-bold text-gray-700">รวม</td>
                <td className="bg-brand-50 px-4 py-3 text-right text-base font-extrabold text-brand-700">{subtotal.toLocaleString()} ฿</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}
    </div>
  );
}

function BankCells({ payTo }: { payTo: PayTo | undefined }) {
  if (!payTo) return <td colSpan={3} className="px-3 py-2 text-xs text-gray-400">ไม่พบข้อมูลบัญชี</td>;
  if (payTo.channelLabel === "เงินสด") {
    return (
      <td colSpan={3} className="px-3 py-2 text-xs font-bold text-amber-700">
        เงินสด (ไม่ต้องโอน)
      </td>
    );
  }
  return (
    <>
      <td className="px-3 py-2 text-gray-600">{payTo.bankName || "-"}</td>
      <td className="px-3 py-2 font-mono text-gray-800">
        {payTo.missing ? <span className="font-sans text-xs font-bold text-red-600">⚠ ยังไม่มีเลขบัญชี</span> : payTo.bankAccountNumber}
      </td>
      <td className="px-3 py-2 text-gray-600">
        {payTo.bankAccountName}
        {payTo.channelLabel && <span className="ml-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">โอนเข้า {payTo.channelLabel}</span>}
      </td>
    </>
  );
}

/** สาขา + โรงงาน pay on the same two dates (20th / 5th), so combining both
 * populations here answers the actual operational question: on this pay day,
 * how much goes to each of the five shared accounts (or as cash), on top of
 * everyone paid to their own account. OWN_ACCOUNT is still shown for a
 * complete headcount/total, but it's not "one transfer" the way the others
 * are — each of those people is still paid individually via the bank file. */
function PaymentChannelSummary({ rows, loading, accounts }: { rows: Row[]; loading: boolean; accounts: Accounts | null }) {
  if (loading || rows.length === 0) return null;

  // Group by where the money actually goes (the pay-to directory's label, which
  // knows every HR-added agent); without account access fall back to the raw channel.
  const groups = new Map<string, { names: string[]; total: number }>();
  for (const r of rows) {
    const payTo = accounts?.[r.id];
    const label = payTo ? (payTo.channelLabel ?? OWN_ACCOUNT_LABEL) : PAYMENT_CHANNEL_LABEL[r.paymentChannel ?? "OWN_ACCOUNT"];
    const g = groups.get(label) ?? { names: [], total: 0 };
    g.names.push(r.name);
    g.total += r.totalPay;
    groups.set(label, g);
  }

  // Own-account first (it's the headcount baseline), then each shared account by name.
  const entries = [...groups.entries()]
    .map(([label, g]) => ({ value: label, label, ...g }))
    .sort((a, b) => (a.label === OWN_ACCOUNT_LABEL ? -1 : b.label === OWN_ACCOUNT_LABEL ? 1 : a.label.localeCompare(b.label, "th")));
  if (entries.length === 0) return null;

  return (
    <div className="mb-4 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="bg-indigo-600 px-4 py-3 text-sm font-extrabold text-white">สรุปยอดโอนตามช่องทางรับเงิน (สาขา+โรงงาน งวดที่เลือก)</div>
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
          <tr>
            <th className="px-4 py-2">ช่องทาง</th>
            <th className="px-3 py-2 text-center">จำนวนคน</th>
            <th className="px-3 py-2">รายชื่อ</th>
            <th className="px-3 py-2 text-right">ยอดรวมที่ต้องเตรียม</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((g) => (
            <tr key={g.value} className={clsx("border-t border-gray-100", g.value === OWN_ACCOUNT_LABEL && "bg-gray-50/60")}>
              <td className="px-4 py-2 font-bold text-gray-800">{g.label}</td>
              <td className="px-3 py-2 text-center text-gray-600">{g.names.length}</td>
              <td className="px-3 py-2 text-xs text-gray-500">{g.value === OWN_ACCOUNT_LABEL ? "(โอนแยกรายคนตามปกติ)" : g.names.join(", ")}</td>
              <td className="px-3 py-2 text-right font-extrabold text-indigo-700">{g.total.toLocaleString()} ฿</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatCard({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  return (
    <div className={clsx("rounded-2xl border p-4 shadow-sm", accent ? "border-2 border-brand-200 bg-brand-50" : "border-gray-200 bg-white")}>
      <p className={clsx("text-xs font-bold uppercase tracking-wide", accent ? "text-brand-600" : "text-gray-400")}>{label}</p>
      <p className={clsx("mt-1 text-2xl font-extrabold", accent ? "text-brand-700" : "text-gray-800")}>{value.toLocaleString()} ฿</p>
    </div>
  );
}

export default function PayrollSummaryClient({
  canViewBranch,
  canViewFactory,
  canViewOffice,
  canExportTransferSummary,
}: {
  canViewBranch: boolean;
  canViewFactory: boolean;
  canViewOffice: boolean;
  canExportTransferSummary: boolean;
}) {
  const [month, setMonth] = useState(() => defaultMonthAndPeriod().month);
  const [period, setPeriod] = useState<Period>(() => defaultMonthAndPeriod().period);
  // Branch/factory are fetched for BOTH periods up front (not just the selected
  // one) so the monthly total below is always a true 1st-to-end-of-month sum,
  // and switching the period toggle doesn't need a refetch.
  const [branchP1Rows, setBranchP1Rows] = useState<Row[]>([]);
  const [branchP2Rows, setBranchP2Rows] = useState<Row[]>([]);
  const [factoryP1Rows, setFactoryP1Rows] = useState<Row[]>([]);
  const [factoryP2Rows, setFactoryP2Rows] = useState<Row[]>([]);
  // Whether each period's numbers come from a closed run rather than a live
  // estimate — the combined transfer-summary export only makes sense once
  // BOTH categories are actually closed (see closedFor below).
  const [branchP1Closed, setBranchP1Closed] = useState(false);
  const [branchP2Closed, setBranchP2Closed] = useState(false);
  const [factoryP1Closed, setFactoryP1Closed] = useState(false);
  const [factoryP2Closed, setFactoryP2Closed] = useState(false);
  const [officeRows, setOfficeRows] = useState<Row[]>([]);
  // PT is aggregated across every Monday-starting week in the month (see
  // mondaysInMonth) and merged per employee, so it can sit alongside the
  // other categories as one "whole month" figure.
  const [ptRows, setPtRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // เลขบัญชีของทุกคน — โหลดครั้งเดียว (ไม่ขึ้นกับเดือน); null = ไม่มีสิทธิ์ดู/โหลดไม่ได้
  const [accounts, setAccounts] = useState<Accounts | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/payroll/bank-directory");
      if (!res.ok || cancelled) return;
      const data = await res.json();
      if (!cancelled) setAccounts(data.accounts);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [branchP1Res, branchP2Res, factoryP1Res, factoryP2Res, officeRes] = await Promise.all([
        canViewBranch ? fetch(`/api/payroll?periodType=BRANCH_PERIOD_1&month=${month}`) : null,
        canViewBranch ? fetch(`/api/payroll?periodType=BRANCH_PERIOD_2&month=${month}`) : null,
        // periodType (not start/end) is required here — only that path checks
        // for an existing closed PayrollRun; a start/end range always
        // live-recomputes and would silently ignore a real close.
        canViewFactory ? fetch(`/api/factory/payroll?periodType=FACTORY_PERIOD_1&month=${month}`) : null,
        canViewFactory ? fetch(`/api/factory/payroll?periodType=FACTORY_PERIOD_2&month=${month}`) : null,
        // OFFICE has no period1/period2 concept — always the whole month.
        canViewOffice ? fetch(`/api/office/payroll?month=${month}`) : null,
      ]);
      const readRows = async (
        res: Response | null,
        setter: (rows: Row[]) => void,
        fallbackError: string,
        closedSetter?: (closed: boolean) => void
      ) => {
        if (!res) return;
        const data = await res.json();
        if (res.ok) {
          setter(data.rows.map((r: Row) => ({ id: r.id, name: r.name, totalPay: r.totalPay, paymentChannel: r.paymentChannel })));
          closedSetter?.(data.closed ?? false);
        } else {
          setError((prev) => prev ?? data.error ?? fallbackError);
        }
      };
      // PT closes weekly, not by period — only weeks that actually pay out
      // within this month are fetched, then merged per employee.
      const ptWeekStarts = canViewBranch ? ptWeekStartsPaidInMonth(month) : [];
      const ptResPromise = Promise.all(ptWeekStarts.map((w) => fetch(`/api/payroll/pt-weekly?weekStart=${w}`)));

      await Promise.all([
        readRows(branchP1Res, setBranchP1Rows, "โหลดข้อมูลเงินเดือนสาขาไม่สำเร็จ", setBranchP1Closed),
        readRows(branchP2Res, setBranchP2Rows, "โหลดข้อมูลเงินเดือนสาขาไม่สำเร็จ", setBranchP2Closed),
        readRows(factoryP1Res, setFactoryP1Rows, "โหลดข้อมูลเงินเดือนโรงงานไม่สำเร็จ", setFactoryP1Closed),
        readRows(factoryP2Res, setFactoryP2Rows, "โหลดข้อมูลเงินเดือนโรงงานไม่สำเร็จ", setFactoryP2Closed),
        readRows(officeRes, setOfficeRows, "โหลดข้อมูลเงินเดือนออฟฟิสไม่สำเร็จ"),
        (async () => {
          const ptResponses = await ptResPromise;
          const ptMap = new Map<string, Row>();
          for (const res of ptResponses) {
            const data = await res.json();
            if (res.ok) {
              for (const r of data.rows as Row[]) {
                const existing = ptMap.get(r.id);
                ptMap.set(r.id, { id: r.id, name: r.name, totalPay: (existing?.totalPay ?? 0) + r.totalPay });
              }
            } else {
              setError((prev) => prev ?? data.error ?? "โหลดข้อมูลเงินเดือน PT ไม่สำเร็จ");
            }
          }
          setPtRows(Array.from(ptMap.values()));
        })(),
      ]);
    } finally {
      setLoading(false);
    }
  }, [month, canViewBranch, canViewFactory, canViewOffice]);

  useEffect(() => {
    load();
  }, [load]);

  const branchRows = period === "period1" ? branchP1Rows : branchP2Rows;
  const factoryRows = period === "period1" ? factoryP1Rows : factoryP2Rows;
  const branchClosed = period === "period1" ? branchP1Closed : branchP2Closed;
  const factoryClosed = period === "period1" ? factoryP1Closed : factoryP2Closed;
  const bothClosed = branchClosed && factoryClosed;

  const branchMonthTotal = sumRows(branchP1Rows) + sumRows(branchP2Rows);
  const factoryMonthTotal = sumRows(factoryP1Rows) + sumRows(factoryP2Rows);
  const officeMonthTotal = sumRows(officeRows);
  const ptMonthTotal = sumRows(ptRows);
  const grandMonthTotal = branchMonthTotal + factoryMonthTotal + officeMonthTotal + ptMonthTotal;

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">สรุปเงินเดือนรวม</h1>
      <p className="mb-4 text-sm text-gray-500">
        ค่าใช้จ่ายพนักงานทั้งเดือน แยกตามหมวด รวม PT รายสัปดาห์ด้วย (เอาเฉพาะรอบที่โอนเงินภายในเดือนนี้ — ดูแยกได้ที่หน้า &quot;เงินเดือน PT&quot;)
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

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}

      <p className="mb-2 text-sm font-extrabold text-gray-700">สรุปทั้งเดือน — จ่ายเท่าไหร่ แยกตามหมวด</p>
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-5">
        {canViewBranch && <StatCard label="สาขา (ทั้งเดือน)" value={branchMonthTotal} />}
        {canViewFactory && <StatCard label="โรงงาน (ทั้งเดือน)" value={factoryMonthTotal} />}
        {canViewOffice && <StatCard label="ออฟฟิส (ทั้งเดือน)" value={officeMonthTotal} />}
        {canViewBranch && <StatCard label="PT รายสัปดาห์ (ทั้งเดือน)" value={ptMonthTotal} />}
        <StatCard label="รวมค่าพนักงานทั้งเดือน" value={grandMonthTotal} accent />
      </div>

      {(canViewBranch || canViewFactory) && (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-extrabold text-gray-700">รายชื่อแยกตามงวด (สาขา/โรงงาน)</p>
            <div className="flex gap-1">
              <button onClick={() => setPeriod("period1")} className={clsx("rounded-full px-4 py-2 text-sm font-bold", period === "period1" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}>
                งวดที่ 1 (1-15) จ่าย 20
              </button>
              <button onClick={() => setPeriod("period2")} className={clsx("rounded-full px-4 py-2 text-sm font-bold", period === "period2" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}>
                งวดที่ 2 (16-สิ้นเดือน) จ่าย 5 เดือนถัดไป
              </button>
            </div>
          </div>

          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {canViewBranch && <StatCard label={`ยอดรวมสาขา (งวดที่เลือก)`} value={sumRows(branchRows)} />}
            {canViewFactory && <StatCard label={`ยอดรวมโรงงาน (งวดที่เลือก)`} value={sumRows(factoryRows)} />}
          </div>

          <PaymentChannelSummary rows={[...branchRows, ...factoryRows]} loading={loading} accounts={accounts} />

          {canExportTransferSummary && !loading && (
            <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4">
              {bothClosed ? (
                <a
                  href={`/api/payroll/transfer-summary/export?month=${month}&period=${period === "period1" ? "1" : "2"}`}
                  className="rounded-full bg-indigo-600 px-4 py-2 text-sm font-extrabold text-white shadow-sm hover:bg-indigo-700"
                >
                  ⬇️ Export Excel รายชื่อโอนเงิน (สาขา+โรงงาน รวมไฟล์เดียว)
                </a>
              ) : (
                <span className="rounded-full bg-orange-100 px-4 py-2 text-xs font-bold text-orange-700">
                  ⚠ ต้องปิดรอบให้ครบก่อนถึง Export ไฟล์รวมได้ —{" "}
                  {branchClosed ? (
                    "✅ สาขาปิดแล้ว"
                  ) : (
                    <a href={`/payroll?month=${month}&period=${period === "period1" ? "1" : "2"}`} className="underline hover:text-orange-900">
                      ⏳ สาขายังไม่ปิด (กดเพื่อไปปิด)
                    </a>
                  )}
                  {" · "}
                  {factoryClosed ? (
                    "✅ โรงงานปิดแล้ว"
                  ) : (
                    <a href={`/factory/payroll?month=${month}&period=${period === "period1" ? "1" : "2"}`} className="underline hover:text-orange-900">
                      ⏳ โรงงานยังไม่ปิด (กดเพื่อไปปิด)
                    </a>
                  )}
                </span>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {canViewBranch && <SimpleTable title="พนักงานสาขา" rows={branchRows} loading={loading} accounts={accounts} accentClass="bg-brand-600" />}
            {canViewFactory && <SimpleTable title="พนักงานโรงงาน" rows={factoryRows} loading={loading} accounts={accounts} accentClass="bg-teal-600" />}
          </div>
        </>
      )}

      {(canViewOffice || canViewBranch) && (
        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {canViewOffice && <SimpleTable title="พนักงานออฟฟิส (รวมทั้งเดือน)" rows={officeRows} loading={loading} accounts={accounts} accentClass="bg-amber-600" />}
          {canViewBranch && <SimpleTable title="พนักงาน Part-time (รวมทั้งเดือน)" rows={ptRows} loading={loading} accounts={accounts} accentClass="bg-purple-600" />}
        </div>
      )}
    </div>
  );
}
