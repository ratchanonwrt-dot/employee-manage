"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import PayrollResultsTable, { type PayrollDisplayRow } from "@/components/PayrollResultsTable";
import ClosePeriodButton from "@/components/ClosePeriodButton";
import ClosedPeriodBankPanel from "@/components/ClosedPeriodBankPanel";
import UnconfirmedBranchList from "@/components/UnconfirmedBranchList";
import ReopenPeriodButton from "@/components/ReopenPeriodButton";
import DateInput from "@/components/DateInput";
import { formatDate, formatDateTime } from "@/lib/dateFormat";

interface BranchConfirmationRow {
  branchId: string;
  code: string;
  name: string;
  confirmed: boolean;
  confirmedByName: string | null;
}

function snapToMonday(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  const day = d.getDay(); // 0 = Sunday
  const offset = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function currentWeekMonday(): string {
  return snapToMonday(new Date().toISOString().slice(0, 10));
}

export default function PtPayrollClient({
  canClose,
  canConfirmBranch,
  canReopen,
}: {
  canClose: boolean;
  canConfirmBranch: boolean;
  canReopen: boolean;
}) {
  const [weekStart, setWeekStart] = useState(currentWeekMonday());
  const [weekEnd, setWeekEnd] = useState("");
  const [rows, setRows] = useState<PayrollDisplayRow[]>([]);
  const [closed, setClosed] = useState(false);
  const [payrollRunId, setPayrollRunId] = useState<string | null>(null);
  const [closedAt, setClosedAt] = useState<string | null>(null);
  const [closedByName, setClosedByName] = useState<string | null>(null);
  const [confirmations, setConfirmations] = useState<{ rows: BranchConfirmationRow[]; allConfirmed: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/payroll/pt-weekly?weekStart=${weekStart}`);
    const data = await res.json();
    if (res.ok) {
      setRows(data.rows);
      setWeekEnd(data.weekEnd);
      setClosed(data.closed ?? false);
      setPayrollRunId(data.payrollRunId ?? null);
      setClosedAt(data.closedAt ?? null);
      setClosedByName(data.closedByName ?? null);
    } else {
      setError(data.error ?? "โหลดข้อมูลไม่สำเร็จ");
      setRows([]);
    }
    setLoading(false);
  }, [weekStart]);

  const loadConfirmations = useCallback(async () => {
    const res = await fetch(`/api/payroll/branch-confirmations?periodType=PART_TIME_WEEKLY&weekStart=${weekStart}`);
    const data = await res.json();
    if (res.ok) setConfirmations({ rows: data.rows, allConfirmed: data.allConfirmed });
  }, [weekStart]);

  useEffect(() => {
    load();
    loadConfirmations();
  }, [load, loadConfirmations]);

  const confirmedCount = confirmations?.rows.filter((r) => r.confirmed).length ?? 0;
  const totalBranches = confirmations?.rows.length ?? 0;
  const allConfirmed = confirmations?.allConfirmed ?? false;

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">เงินเดือน Part-time (รายสัปดาห์)</h1>
      <p className="mb-4 text-sm text-gray-500">ตัดยอดทุกวันอาทิตย์ จ่ายวันจันทร์ถัดไป — ค่าแรง/วัน × วันที่มาทำงาน (กะครึ่งวัน 15:00-ปิดร้าน คิด 400 บาท/กะ)</p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">สัปดาห์ (เริ่มวันจันทร์)</label>
        <DateInput
          value={weekStart}
          onChange={(v) => setWeekStart(snapToMonday(v))}
          className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none"
        />
        {weekEnd && (
          <span className="rounded-full bg-brand-50 px-3 py-1 text-sm font-bold text-brand-700">
            {formatDate(weekStart)} ถึง {formatDate(weekEnd)} (จ่าย {formatDate(new Date(Date.parse(`${weekEnd}T00:00:00.000Z`) + 86400000))})
          </span>
        )}
        <button
          onClick={() => setWeekStart(currentWeekMonday())}
          className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600 hover:bg-gray-200"
        >
          สัปดาห์นี้
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4">
        {closed ? (
          <>
            <span className="rounded-full bg-gray-200 px-4 py-2 text-sm font-extrabold text-gray-700">
              🔒 ปิดรอบแล้วเมื่อ {formatDateTime(closedAt)} โดย {closedByName}
            </span>
            {canReopen && payrollRunId && (
              <ReopenPeriodButton payrollRunId={payrollRunId} onReopened={() => { load(); loadConfirmations(); }} />
            )}
          </>
        ) : (
          <>
            <span className={clsx("rounded-full px-4 py-2 text-sm font-extrabold text-white", allConfirmed ? "bg-green-500" : "bg-orange-500")}>
              {allConfirmed ? `✅ สาขายืนยันครบ ${confirmedCount}/${totalBranches}` : `⏳ รอสาขายืนยัน ${confirmedCount}/${totalBranches}`}
            </span>
            {canClose && (
              <ClosePeriodButton
                periodType="PART_TIME_WEEKLY"
                weekStart={weekStart}
                disabled={!allConfirmed}
                disabledReason={!allConfirmed ? "ต้องรอสาขายืนยันข้อมูลครบทุกสาขาก่อน" : undefined}
                confirmLabel={`สัปดาห์ ${formatDate(weekStart)}`}
                onClosed={() => {
                  load();
                  loadConfirmations();
                }}
              />
            )}
            {!allConfirmed && confirmations && (
              <UnconfirmedBranchList
                rows={confirmations.rows}
                canConfirm={canConfirmBranch}
                periodType="PART_TIME_WEEKLY"
                weekStart={weekStart}
                onConfirmed={loadConfirmations}
              />
            )}
          </>
        )}
        {closed && payrollRunId && canClose && (
          <a href={`/api/payroll/periods/${payrollRunId}/export`} className="rounded-full bg-brand-600 px-4 py-2 text-sm font-extrabold text-white shadow-sm hover:bg-brand-700">
            ⬇️ Export Excel ส่งบัญชี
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
        {closed && payrollRunId && <ClosedPeriodBankPanel payrollRunId={payrollRunId} />}
      </div>

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <PayrollResultsTable rows={rows.filter((r) => r.rangeWorkDays > 0)} mode="pt" />
      )}
    </div>
  );
}
