"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import DateInput from "@/components/DateInput";
import { formatDate } from "@/lib/dateFormat";

type Kind = "schedule" | "branch-adjustments" | "factory-adjustments";
type AdjustmentType =
  | "OT" | "ABSENCE" | "LEAVE" | "LATE" | "ADVANCE" | "HOLIDAY" | "TRANSPORT_ADVANCE" | "TRANSPORT_REPAY"
  | "OTHER_INCOME" | "OTHER_DEDUCTION" | "REWARD" | "BACK_PAY" | "BONUS" | "OTHER_ADVANCE" | "WELFARE_FUND";
type ShiftStatus = "WORKING" | "OFF" | "AVAILABLE" | "NOT_SCHEDULED";

interface ScheduleEntry {
  id: string;
  employeeName: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  date: string;
  status: ShiftStatus;
  branchName: string | null;
  shiftLength: "FULL_DAY" | "HALF_DAY";
  specialRateAmount: number | null;
  note: string | null;
  recordedByName: string;
  approvedByName: string | null;
  approvedAt: string | null;
}

interface AdjustmentEntry {
  id: string;
  employeeName: string;
  date: string;
  type: AdjustmentType;
  amount: number;
  note: string | null;
  recordedByName: string;
  approvedByName: string | null;
  approvedAt: string | null;
}

const TABS: { key: Kind; label: string }[] = [
  { key: "schedule", label: "ตารางเข้าเวร (สาขา+PT)" },
  { key: "branch-adjustments", label: "OT/ขาด/ลา/เบิก สาขา" },
  { key: "factory-adjustments", label: "OT/ขาด/ลา/เบิก โรงงาน" },
];

const STATUS_LABEL: Record<ShiftStatus, string> = { WORKING: "ทำงาน", OFF: "หยุด", AVAILABLE: "ว่าง", NOT_SCHEDULED: "ไม่เข้ากะ" };
const TYPE_LABEL: Record<AdjustmentType, string> = {
  OT: "OT",
  ABSENCE: "ขาดงาน",
  LEAVE: "ลา",
  LATE: "มาสาย",
  ADVANCE: "เบิกล่วงหน้า",
  HOLIDAY: "ค่าทำงานวันหยุด",
  TRANSPORT_ADVANCE: "ค่ารถเบิกล่วงหน้า",
  TRANSPORT_REPAY: "ค่ารถเบิกคืน",
  OTHER_INCOME: "เงินได้อื่นๆ",
  OTHER_DEDUCTION: "หักอื่นๆ",
  REWARD: "ค่าเงินรางวัล",
  BACK_PAY: "เงินจ่ายคืน (Back pay)",
  BONUS: "โบนัส",
  OTHER_ADVANCE: "เบิกล่วงหน้า (ไม่ใช่เงินเดือน)",
  WELFARE_FUND: "กองทุนสงเคราะห์ลูกจ้าง (0.25%)",
};
const ADDITIVE_TYPES: ReadonlySet<AdjustmentType> = new Set(["OT", "HOLIDAY", "TRANSPORT_ADVANCE", "TRANSPORT_REPAY", "OTHER_INCOME", "REWARD", "BACK_PAY", "BONUS"]);

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function firstOfMonthStr() {
  return `${todayStr().slice(0, 7)}-01`;
}

const TAB_KEYS: readonly Kind[] = ["schedule", "branch-adjustments", "factory-adjustments"];

export default function ApprovalsClient({ canApprove }: { canApprove: boolean }) {
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const initialTab = (TAB_KEYS as readonly string[]).includes(requestedTab ?? "") ? (requestedTab as Kind) : "schedule";
  const [tab, setTab] = useState<Kind>(initialTab);
  const [start, setStart] = useState(firstOfMonthStr());
  const [end, setEnd] = useState(todayStr());
  const [scheduleEntries, setScheduleEntries] = useState<ScheduleEntry[]>([]);
  const [adjustmentEntries, setAdjustmentEntries] = useState<AdjustmentEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [approvingAll, setApprovingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/approvals/${tab}?start=${start}&end=${end}`);
    const data = await res.json();
    if (res.ok) {
      if (tab === "schedule") setScheduleEntries(data.entries);
      else setAdjustmentEntries(data.entries);
    } else {
      setError(data.error ?? "โหลดข้อมูลไม่สำเร็จ");
    }
    setLoading(false);
  }, [tab, start, end]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleApprove(id: string, approved: boolean) {
    setBusyId(id);
    const res = await fetch(`/api/approvals/${tab}/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approved }),
    });
    setBusyId(null);
    if (res.ok) load();
  }

  async function reject(id: string) {
    if (!confirm("ปฏิเสธรายการนี้? รายการจะถูกลบออกและจะไม่ถูกนับในเงินเดือน")) return;
    setBusyId(id);
    const res = await fetch(`/api/approvals/${tab}/${id}`, { method: "DELETE" });
    setBusyId(null);
    if (res.ok) load();
  }

  async function approveAll() {
    setApprovingAll(true);
    const res = await fetch(`/api/approvals/${tab}?start=${start}&end=${end}`, { method: "POST" });
    setApprovingAll(false);
    if (res.ok) load();
  }

  const entries = tab === "schedule" ? scheduleEntries : adjustmentEntries;
  const pendingCount = tab === "schedule" ? scheduleEntries.filter((e) => !e.approvedAt).length : adjustmentEntries.filter((e) => !e.approvedAt).length;

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">Approve ข้อมูลก่อนปิดรอบเงินเดือน</h1>
      <p className="mb-4 text-sm text-gray-500">
        ตรวจสอบว่าพนักงานเข้างานจริงตามที่ HR กรอกไว้ + ยอด OT/ขาด/ลา/สาย ถูกต้อง — HR จะปิดรอบจ่ายเงินเดือนสาขาได้ก็ต่อเมื่อ Approve ครบทุกรายการในช่วงนั้นแล้ว
      </p>

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={clsx("rounded-full px-4 py-2 text-sm font-bold", tab === t.key ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600")}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">ช่วงวันที่</label>
        <DateInput value={start} onChange={(v) => setStart(v)} className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800" />
        <span>-</span>
        <DateInput value={end} onChange={(v) => setEnd(v)} className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800" />
        <span className={clsx("rounded-full px-4 py-1 text-sm font-extrabold text-white", pendingCount > 0 ? "bg-orange-500" : "bg-green-500")}>
          {pendingCount > 0 ? `⏳ รอ Approve ${pendingCount} รายการ` : "✅ Approve ครบแล้ว"}
        </span>
        {canApprove && pendingCount > 0 && (
          <button onClick={approveAll} disabled={approvingAll} className="rounded-full bg-brand-600 px-4 py-2 text-sm font-extrabold text-white shadow-sm hover:bg-brand-700 disabled:opacity-50">
            {approvingAll ? "กำลัง Approve..." : `Approve ทั้งหมด (${pendingCount})`}
          </button>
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
                <th className="px-4 py-3">วันที่</th>
                <th className="px-4 py-3">ชื่อ</th>
                <th className="px-4 py-3">{tab === "schedule" ? "สถานะ/สาขา" : "ประเภท/ยอด"}</th>
                <th className="px-4 py-3">หมายเหตุ</th>
                <th className="px-4 py-3">บันทึกโดย</th>
                <th className="px-4 py-3">สถานะ Approve</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-gray-400">
                    ไม่พบรายการในช่วงนี้
                  </td>
                </tr>
              ) : tab === "schedule" ? (
                scheduleEntries.map((e) => (
                  <tr key={e.id} className="border-t border-gray-100">
                    <td className="px-4 py-2 tabular-nums text-gray-600">{formatDate(e.date)}</td>
                    <td className="px-4 py-2 font-bold text-gray-800">{e.employeeName}</td>
                    <td className="px-4 py-2">
                      {e.status === "WORKING" ? (
                        <span>
                          {e.branchName}
                          {e.specialRateAmount != null ? ` (พิเศษ ${e.specialRateAmount.toLocaleString()} บาท)` : e.shiftLength === "HALF_DAY" ? " (ครึ่งวัน)" : ""}
                        </span>
                      ) : (
                        <span className="text-gray-500">{STATUS_LABEL[e.status]}</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-gray-500">{e.note ?? "-"}</td>
                    <td className="px-4 py-2 text-gray-500">{e.recordedByName}</td>
                    <td className="px-4 py-2">
                      {e.approvedAt ? (
                        <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">✅ Approved โดย {e.approvedByName}</span>
                      ) : (
                        <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-700">รออนุมัติ</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      {canApprove && (
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => toggleApprove(e.id, !e.approvedAt)}
                            disabled={busyId === e.id}
                            className={clsx(
                              "rounded-full px-3 py-1 text-xs font-bold disabled:opacity-50",
                              e.approvedAt ? "bg-gray-100 text-gray-600" : "bg-brand-600 text-white"
                            )}
                          >
                            {busyId === e.id ? "..." : e.approvedAt ? "ยกเลิก Approve" : "Approve"}
                          </button>
                          <button
                            onClick={() => reject(e.id)}
                            disabled={busyId === e.id}
                            className="rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-600 disabled:opacity-50"
                          >
                            ❌ Reject
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                adjustmentEntries.map((e) => (
                  <tr key={e.id} className="border-t border-gray-100">
                    <td className="px-4 py-2 tabular-nums text-gray-600">{formatDate(e.date)}</td>
                    <td className="px-4 py-2 font-bold text-gray-800">{e.employeeName}</td>
                    <td className="px-4 py-2">
                      <span className={clsx("rounded-full px-2 py-0.5 text-xs font-bold", ADDITIVE_TYPES.has(e.type) ? "bg-purple-100 text-purple-700" : "bg-red-100 text-red-700")}>
                        {TYPE_LABEL[e.type]}
                      </span>{" "}
                      {e.type === "LEAVE" && e.amount === 0 ? (
                        <span className="font-bold text-green-600">ไม่หักเงิน</span>
                      ) : (
                        <>
                          {ADDITIVE_TYPES.has(e.type) ? "+" : "-"}
                          {e.amount.toLocaleString()} บาท
                        </>
                      )}
                    </td>
                    <td className="px-4 py-2 text-gray-500">{e.note ?? "-"}</td>
                    <td className="px-4 py-2 text-gray-500">{e.recordedByName}</td>
                    <td className="px-4 py-2">
                      {e.approvedAt ? (
                        <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">✅ Approved โดย {e.approvedByName}</span>
                      ) : (
                        <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-700">รออนุมัติ</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      {canApprove && (
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => toggleApprove(e.id, !e.approvedAt)}
                            disabled={busyId === e.id}
                            className={clsx(
                              "rounded-full px-3 py-1 text-xs font-bold disabled:opacity-50",
                              e.approvedAt ? "bg-gray-100 text-gray-600" : "bg-brand-600 text-white"
                            )}
                          >
                            {busyId === e.id ? "..." : e.approvedAt ? "ยกเลิก Approve" : "Approve"}
                          </button>
                          <button
                            onClick={() => reject(e.id)}
                            disabled={busyId === e.id}
                            className="rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-600 disabled:opacity-50"
                          >
                            ❌ Reject
                          </button>
                        </div>
                      )}
                    </td>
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
