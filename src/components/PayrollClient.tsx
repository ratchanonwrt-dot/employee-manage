"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import PayrollResultsTable, { type PayrollDisplayRow } from "@/components/PayrollResultsTable";
import ClosePeriodButton from "@/components/ClosePeriodButton";
import ClosedPeriodBankPanel from "@/components/ClosedPeriodBankPanel";
import UnconfirmedBranchList from "@/components/UnconfirmedBranchList";
import ReopenPeriodButton from "@/components/ReopenPeriodButton";
import { formatDateTime } from "@/lib/dateFormat";

type Mode = "period1" | "period2" | "custom";

interface BranchConfirmationRow {
  branchId: string;
  code: string;
  name: string;
  confirmed: boolean;
  confirmedByName: string | null;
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

export default function PayrollClient({
  canClose,
  canEditAdvance,
  canConfirmBranch,
  canReopen,
}: {
  canClose: boolean;
  canEditAdvance: boolean;
  canConfirmBranch: boolean;
  canReopen: boolean;
}) {
  // A link from /payroll/summary's "ยังไม่ปิด" badge carries ?month=&period= so
  // this page lands directly on the period that needs closing, instead of
  // always defaulting to the current month/period 1.
  const searchParams = useSearchParams();
  const initialPeriod = searchParams.get("period");
  const [mode, setMode] = useState<Mode>(initialPeriod === "2" ? "period2" : "period1");
  const [month, setMonth] = useState(searchParams.get("month") || currentMonth());
  const [startDay, setStartDay] = useState(1);
  const [endDay, setEndDay] = useState(7);
  const [rows, setRows] = useState<PayrollDisplayRow[]>([]);
  const [closed, setClosed] = useState(false);
  const [payrollRunId, setPayrollRunId] = useState<string | null>(null);
  const [closedAt, setClosedAt] = useState<string | null>(null);
  const [closedByName, setClosedByName] = useState<string | null>(null);
  const [confirmations, setConfirmations] = useState<{ rows: BranchConfirmationRow[]; allConfirmed: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalMonthDays = daysInMonth(month);
  const periodType = mode === "period1" ? "BRANCH_PERIOD_1" : mode === "period2" ? "BRANCH_PERIOD_2" : null;
  const rangeEnd =
    mode === "period1" ? `${month}-15` : mode === "period2" ? `${month}-${pad(totalMonthDays)}` : `${month}-${pad(Math.min(endDay, totalMonthDays))}`;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const url =
      mode === "custom"
        ? `/api/payroll?start=${month}-${pad(startDay)}&end=${month}-${pad(Math.min(endDay, totalMonthDays))}`
        : `/api/payroll?periodType=${periodType}&month=${month}`;
    const res = await fetch(url);
    const data = await res.json();
    if (res.ok) {
      setRows(data.rows);
      setClosed(data.closed ?? false);
      setPayrollRunId(data.payrollRunId ?? null);
      setClosedAt(data.closedAt ?? null);
      setClosedByName(data.closedByName ?? null);
    } else {
      setError(data.error ?? "โหลดข้อมูลไม่สำเร็จ");
      setRows([]);
    }
    setLoading(false);
    setInitialized(true);
  }, [mode, month, startDay, endDay, totalMonthDays, periodType]);

  const loadConfirmations = useCallback(async () => {
    if (!periodType) {
      setConfirmations(null);
      return;
    }
    const res = await fetch(`/api/payroll/branch-confirmations?periodType=${periodType}&month=${month}`);
    const data = await res.json();
    if (res.ok) setConfirmations({ rows: data.rows, allConfirmed: data.allConfirmed });
  }, [periodType, month]);

  useEffect(() => {
    load();
    loadConfirmations();
  }, [load, loadConfirmations]);

  function preset(s: number, e: number) {
    setStartDay(s);
    setEndDay(e);
  }

  const confirmedCount = confirmations?.rows.filter((r) => r.confirmed).length ?? 0;
  const totalBranches = confirmations?.rows.length ?? 0;
  const allConfirmed = confirmations?.allConfirmed ?? false;

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">คำนวณเงินเดือน/ค่าแรง (พนักงานสาขา)</h1>
      <p className="mb-4 text-sm text-gray-500">
        พนักงานประจำ: คิดจากวันที่จ้างจริงในงวดนั้น หารเต็มเดือน 30 วันเสมอ (ไม่ใช้จำนวนวันจริงของเดือน/วันตามตาราง) เช่น จ้างจริง 4 วันในงวด = เงินเดือน × 4/30 — วันหยุดนับเป็นวันจ่ายปกติ
        มีผลเฉพาะกรณีเข้างาน/ลาออกไม่เต็มเดือน (ดูที่หน้า &quot;เริ่มงาน/ลาออกไม่เต็มเดือน&quot;) ส่วน ขาด/ลา/สาย/เบิกล่วงหน้า/OT หักหรือบวกแยกต่างหากที่หน้า &quot;OT/ขาด/ลา/เบิก&quot; โดยผู้จัดการ
        · Part-time: ค่าแรง/วัน × วันที่มาทำงาน (กะครึ่งวัน 15:00-ปิดร้าน คิด 400 บาท/กะ) ไม่เกี่ยวกับงวด 1/2 — จ่ายเป็นรายสัปดาห์
        <br />
        <span className="text-brand-600">OT จ่ายรวมทั้งเดือนในงวด 2 (สิ้นเดือน) เท่านั้น</span> — งวด 1 จะไม่มียอด OT · ขาด/ลา/สาย/เบิกล่วงหน้า หักตามงวดที่ตรงกับวันที่บันทึกตามปกติ
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button onClick={() => setMode("period1")} className={clsx("rounded-full px-4 py-2 text-sm font-bold", mode === "period1" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}>
          งวดที่ 1 (1-15) จ่าย 20
        </button>
        <button onClick={() => setMode("period2")} className={clsx("rounded-full px-4 py-2 text-sm font-bold", mode === "period2" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}>
          งวดที่ 2 (16-สิ้นเดือน) จ่าย 5 เดือนถัดไป
        </button>
        <button onClick={() => setMode("custom")} className={clsx("rounded-full px-4 py-2 text-sm font-bold", mode === "custom" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}>
          กำหนดเอง
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">เดือน</label>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none"
        />

        {mode === "custom" && (
          <>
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
              <input type="number" min={1} max={totalMonthDays} value={startDay} onChange={(e) => setStartDay(Number(e.target.value))} className="w-14 rounded border border-gray-300 px-1 py-1 text-center text-sm font-bold" />
              <span>-</span>
              <input type="number" min={1} max={totalMonthDays} value={endDay} onChange={(e) => setEndDay(Number(e.target.value))} className="w-14 rounded border border-gray-300 px-1 py-1 text-center text-sm font-bold" />
            </div>
            <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-500">ช่วงกำหนดเองไม่สามารถปิดรอบได้</span>
          </>
        )}
      </div>

      {mode !== "custom" && (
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
                  periodType={periodType!}
                  month={month}
                  disabled={!allConfirmed}
                  disabledReason={!allConfirmed ? "ต้องรอสาขายืนยันข้อมูลครบทุกสาขาก่อน (ดูที่หน้า \"ตรวจสอบข้อมูลสาขา\")" : undefined}
                  confirmLabel={mode === "period1" ? "งวดที่ 1" : "งวดที่ 2"}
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
                  periodType={periodType!}
                  month={month}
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
      )}

      <p className="mb-3 text-xs font-medium text-gray-500">
        คอลัมน์ &quot;ค่ารถ&quot; และ &quot;อื่นๆ&quot; คือยอดที่บันทึกไว้ที่หน้า &quot;OT/ขาด/ลา/เบิก&quot; (ค่ารถเบิกล่วงหน้า/เบิกคืน, เงินได้อื่นๆ) — บวกเข้าตามงวดที่ตรงกับวันที่บันทึก ไม่มีการคำนวณอัตโนมัติจากตารางเวรอีกต่อไป
      </p>

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}

      {!initialized ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <PayrollResultsTable
          rows={rows}
          mode="branch"
          advanceContext={{ rangeEnd, editable: canEditAdvance && !closed, onSaved: load }}
        />
      )}
    </div>
  );
}
