"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import DateInput from "@/components/DateInput";
import { formatDate, formatDayMonth, formatMonth } from "@/lib/dateFormat";

type Mode = "period1" | "period2" | "pt";

interface BranchConfirmationRow {
  branchId: string;
  code: string;
  name: string;
  confirmed: boolean;
  confirmedByName: string | null;
  confirmedAt: string | null;
  note: string | null;
}

interface RosterEmployee {
  id: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  dates: { date: string; shiftLength: "FULL_DAY" | "HALF_DAY" }[];
}

interface RosterData {
  branchName: string;
  periodStart: string;
  periodEnd: string;
  roster: RosterEmployee[];
}

// All dates in this app are UTC-midnight values (@db.Date) — parse/format with
// explicit "Z" and UTC getters throughout, matching shiftCoverage.ts's getWeekday().
const WEEKDAY_TH = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"]; // Date.getUTCDay(): 0=Sun

function weekdayLabel(dateStr: string): string {
  return WEEKDAY_TH[new Date(`${dateStr}T00:00:00.000Z`).getUTCDay()];
}

/** All calendar dates from start to end, inclusive (YYYY-MM-DD strings). */
function datesInRange(startStr: string, endStr: string): string[] {
  const start = new Date(`${startStr}T00:00:00.000Z`);
  const end = new Date(`${endStr}T00:00:00.000Z`);
  const dates: string[] = [];
  for (let d = start; d <= end; d = new Date(d.getTime() + 86400000)) {
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

/** Re-groups the per-employee roster into per-date rows — "who worked this
 * specific day", which is what a manager scanning a week/half-month actually
 * wants to eyeball, rather than each person's own scattered date list. */
function buildDateRows(data: RosterData): { date: string; names: string[] }[] {
  return datesInRange(data.periodStart, data.periodEnd).map((date) => {
    const names = data.roster
      .filter((emp) => emp.dates.some((d) => d.date === date))
      .map((emp) => {
        const match = emp.dates.find((d) => d.date === date)!;
        return emp.name + (match.shiftLength === "HALF_DAY" ? " (½)" : "");
      });
    return { date, names };
  });
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}
function snapToMonday(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  const day = d.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function currentWeekMonday(): string {
  return snapToMonday(new Date().toISOString().slice(0, 10));
}
/** Simple, no-thinking-required default: days 1-15 -> this month's Period 1 is
 * the pending task; day 16 onward -> this month's Period 2 is the pending task. */
function defaultMode(): Mode {
  return new Date().getDate() <= 15 ? "period1" : "period2";
}

export default function PayrollReviewClient() {
  const [mode, setMode] = useState<Mode>(defaultMode());
  const [month, setMonth] = useState(currentMonth());
  const [weekStart, setWeekStart] = useState(currentWeekMonday());
  const [rows, setRows] = useState<BranchConfirmationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [expandedBranchId, setExpandedBranchId] = useState<string | null>(null);
  const [rosterCache, setRosterCache] = useState<Record<string, RosterData>>({});
  const [rosterLoadingId, setRosterLoadingId] = useState<string | null>(null);

  const periodType = mode === "period1" ? "BRANCH_PERIOD_1" : mode === "period2" ? "BRANCH_PERIOD_2" : "PART_TIME_WEEKLY";
  const periodLabel = mode === "period1" ? `งวดที่ 1 เดือน ${formatMonth(month)} (1-15)` : mode === "period2" ? `งวดที่ 2 เดือน ${formatMonth(month)} (16-สิ้นเดือน)` : `สัปดาห์ ${formatDate(weekStart)}`;

  const load = useCallback(async () => {
    setLoading(true);
    const qs = mode === "pt" ? `weekStart=${weekStart}` : `month=${month}`;
    const res = await fetch(`/api/payroll/branch-confirmations?periodType=${periodType}&${qs}`);
    const data = await res.json();
    if (res.ok) setRows(data.rows);
    setLoading(false);
  }, [periodType, month, weekStart, mode]);

  useEffect(() => {
    load();
    // Roster data is specific to the period being viewed — drop the cache and
    // close any expanded card when the period selection changes.
    setRosterCache({});
    setExpandedBranchId(null);
  }, [load]);

  async function toggleRoster(branchId: string) {
    if (expandedBranchId === branchId) {
      setExpandedBranchId(null);
      return;
    }
    setExpandedBranchId(branchId);
    if (rosterCache[branchId]) return;
    setRosterLoadingId(branchId);
    const qs = mode === "pt" ? `weekStart=${weekStart}` : `month=${month}`;
    const res = await fetch(`/api/payroll/branch-detail?branchId=${branchId}&periodType=${periodType}&${qs}`);
    const data = await res.json();
    setRosterLoadingId(null);
    if (res.ok) setRosterCache((prev) => ({ ...prev, [branchId]: data }));
  }

  async function confirm(branchId: string) {
    setConfirmingId(branchId);
    const body: Record<string, string> = { branchId, periodType };
    if (mode === "pt") body.weekStart = weekStart;
    else body.month = month;
    await fetch("/api/payroll/branch-confirmations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setConfirmingId(null);
    load();
  }

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">ตรวจสอบข้อมูลสาขาก่อนปิดรอบเงินเดือน</h1>
      <p className="mb-6 text-base text-gray-600">
        ตรวจดูว่าตารางเวรของสาขาถูกต้อง แล้วกด <span className="font-extrabold text-green-700">&quot;ยืนยันข้อมูลถูกต้อง&quot;</span> — HR จะปิดรอบและจ่ายเงินเดือนได้ก็ต่อเมื่อทุกสาขายืนยันครบแล้วเท่านั้น
      </p>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="flex gap-2">
          <button onClick={() => setMode("period1")} className={clsx("rounded-full px-4 py-2 text-base font-bold", mode === "period1" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}>
            งวดที่ 1
          </button>
          <button onClick={() => setMode("period2")} className={clsx("rounded-full px-4 py-2 text-base font-bold", mode === "period2" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}>
            งวดที่ 2
          </button>
          <button onClick={() => setMode("pt")} className={clsx("rounded-full px-4 py-2 text-base font-bold", mode === "pt" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}>
            PT รายสัปดาห์
          </button>
        </div>
        {mode !== "pt" ? (
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800" />
        ) : (
          <DateInput value={weekStart} onChange={(v) => setWeekStart(snapToMonday(v))} className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800" />
        )}
        <span className="rounded-full bg-brand-50 px-4 py-2 text-sm font-bold text-brand-700">{periodLabel}</span>
      </div>

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((b) => (
            <div key={b.branchId} className={clsx("rounded-2xl border-2 p-5 shadow-sm", b.confirmed ? "border-green-300 bg-green-50" : "border-gray-200 bg-white")}>
              <p className="mb-3 text-xl font-extrabold text-gray-800">{b.name}</p>
              {b.confirmed ? (
                <div className="mb-3">
                  <div className="rounded-full bg-green-500 px-4 py-2 text-center text-base font-extrabold text-white">✅ ยืนยันแล้ว โดย {b.confirmedByName}</div>
                  {b.note && <p className="mt-1 text-center text-xs text-gray-400">{b.note}</p>}
                </div>
              ) : (
                <div className="mb-3 rounded-full bg-gray-200 px-4 py-2 text-center text-base font-extrabold text-gray-600">ยังไม่ตรวจสอบ</div>
              )}
              <div className="flex flex-col gap-2">
                {!b.confirmed && (
                  <button
                    onClick={() => confirm(b.branchId)}
                    disabled={confirmingId === b.branchId}
                    className="w-full rounded-xl bg-green-600 px-4 py-3 text-lg font-extrabold text-white shadow-sm disabled:opacity-50"
                  >
                    {confirmingId === b.branchId ? "กำลังบันทึก..." : "✅ ยืนยันข้อมูลถูกต้อง"}
                  </button>
                )}
                <button
                  onClick={() => toggleRoster(b.branchId)}
                  className="w-full rounded-xl bg-gray-100 px-4 py-2 text-center text-sm font-bold text-gray-600 hover:bg-gray-200"
                >
                  {expandedBranchId === b.branchId ? "ซ่อนรายชื่อ ▲" : "👀 ดูว่าใครเข้าบ้าง ▼"}
                </button>
              </div>

              {expandedBranchId === b.branchId && (
                <div className="mt-3 rounded-xl border border-gray-200 bg-white p-3">
                  {rosterLoadingId === b.branchId ? (
                    <p className="text-sm text-gray-400">กำลังโหลด...</p>
                  ) : !rosterCache[b.branchId] || rosterCache[b.branchId].roster.length === 0 ? (
                    <p className="text-sm font-bold text-orange-600">⚠ ไม่มีพนักงานเข้าสาขานี้ในช่วงนี้เลย</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {buildDateRows(rosterCache[b.branchId]).map((row) => (
                        <li key={row.date} className="text-sm">
                          <span className="font-bold text-gray-800">
                            {formatDayMonth(row.date)} ({weekdayLabel(row.date)})
                          </span>
                          <span className="text-gray-500"> - </span>
                          {row.names.length === 0 ? (
                            <span className="text-xs text-gray-400">ไม่มีใครเข้า</span>
                          ) : (
                            <span className="text-xs text-gray-600">{row.names.join(", ")}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
