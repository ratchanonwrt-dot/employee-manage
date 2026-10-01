"use client";

import { useCallback, useEffect, useState } from "react";
import DateInput from "@/components/DateInput";
import { formatDate } from "@/lib/dateFormat";

type AdjustmentType =
  | "OT" | "ABSENCE" | "LEAVE" | "LATE" | "ADVANCE" | "HOLIDAY" | "TRANSPORT_ADVANCE" | "TRANSPORT_REPAY"
  | "OTHER_INCOME" | "OTHER_DEDUCTION" | "REWARD" | "BACK_PAY" | "BONUS" | "OTHER_ADVANCE" | "WELFARE_FUND";

interface Employee {
  id: string;
  name: string;
}

interface Entry {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  type: AdjustmentType;
  amount: number;
  note: string | null;
  recordedByName: string;
  createdAt: string;
}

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
const TYPE_BADGE: Record<AdjustmentType, string> = {
  OT: "bg-purple-100 text-purple-700",
  ABSENCE: "bg-red-100 text-red-700",
  LEAVE: "bg-blue-100 text-blue-700",
  LATE: "bg-orange-100 text-orange-700",
  ADVANCE: "bg-amber-100 text-amber-700",
  HOLIDAY: "bg-emerald-100 text-emerald-700",
  TRANSPORT_ADVANCE: "bg-teal-100 text-teal-700",
  TRANSPORT_REPAY: "bg-teal-100 text-teal-700",
  OTHER_INCOME: "bg-emerald-100 text-emerald-700",
  OTHER_DEDUCTION: "bg-red-100 text-red-700",
  REWARD: "bg-emerald-100 text-emerald-700",
  BACK_PAY: "bg-emerald-100 text-emerald-700",
  BONUS: "bg-emerald-100 text-emerald-700",
  OTHER_ADVANCE: "bg-amber-100 text-amber-700",
  WELFARE_FUND: "bg-red-100 text-red-700",
};

const ADDITIVE_TYPES: ReadonlySet<AdjustmentType> = new Set(["OT", "HOLIDAY", "TRANSPORT_ADVANCE", "TRANSPORT_REPAY", "OTHER_INCOME", "REWARD", "BACK_PAY", "BONUS"]);

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function firstOfMonthStr() {
  return `${todayStr().slice(0, 7)}-01`;
}

export default function BranchAdjustmentsPage() {
  const [start, setStart] = useState(firstOfMonthStr());
  const [end, setEnd] = useState(todayStr());
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [employeeId, setEmployeeId] = useState("");
  const [date, setDate] = useState(todayStr());
  const [type, setType] = useState<AdjustmentType>("OT");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [noDeduct, setNoDeduct] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/adjustments/branch?start=${start}&end=${end}`);
    const data = await res.json();
    if (res.ok) {
      setEmployees(data.employees);
      setEntries(data.entries);
      if (!employeeId && data.employees.length > 0) setEmployeeId(data.employees[0].id);
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end]);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    setError(null);
    if (!employeeId) {
      setError("กรุณาเลือกพนักงาน");
      return;
    }
    const isNoDeductLeave = type === "LEAVE" && noDeduct;
    const amountNum = isNoDeductLeave ? 0 : Number(amount);
    if (!isNoDeductLeave && (!amount || Number.isNaN(amountNum) || amountNum < 0)) {
      setError("กรุณากรอกยอดเงินให้ถูกต้อง");
      return;
    }
    if (isNoDeductLeave && !note.trim()) {
      setError("ลาไม่หักเงิน ต้องกรอกหมายเหตุว่าทำไมไม่หัก");
      return;
    }
    setSaving(true);
    const res = await fetch("/api/adjustments/branch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeId, date, type, amount: amountNum, note: note || undefined }),
    });
    const data = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok) {
      setError(data?.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setAmount("");
    setNote("");
    setNoDeduct(false);
    // The API returns the new row in the same shape as the list, so it can go
    // straight into the table — no second round trip, no table flashing to
    // "loading" after every entry. Only shown if it falls inside the date
    // filter, exactly as a re-fetch would have decided.
    const created: Entry | undefined = data?.entry;
    if (created && created.date >= start && created.date <= end) {
      setEntries((prev) => [created, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
    }
  }

  async function remove(id: string) {
    if (!confirm("ลบรายการนี้?")) return;
    const res = await fetch(`/api/adjustments/branch/${id}`, { method: "DELETE" });
    if (res.ok) setEntries((prev) => prev.filter((e) => e.id !== id));
  }

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">OT / ขาด / ลา / เบิก (พนักงานสาขา)</h1>
      <p className="mb-4 text-sm text-gray-500">
        บันทึกยอด OT (บวกเงินเดือน) หรือ ขาด/ลา/สาย (หักเงินเดือน) เป็นยอดเงินตรง ๆ — จะถูกรวมเข้าเงินเดือนอัตโนมัติตอนคำนวณ · OT จ่ายรวมเฉพาะงวดสิ้นเดือน (งวด 2) เท่านั้น
        ส่วนขาด/ลา/สาย หักในงวดที่ตรงกับวันที่บันทึก · เงินเดือนล่วงหน้ากรอกที่หน้าคำนวณเงินเดือนโดยตรง
      </p>

      <div className="mb-6 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-extrabold text-gray-700">เพิ่มรายการใหม่</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-gray-500">พนักงาน</label>
            <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="rounded-lg border-2 border-gray-200 px-3 py-2 text-sm font-bold text-gray-800">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-gray-500">วันที่</label>
            <DateInput value={date} onChange={(v) => setDate(v)} className="rounded-lg border-2 border-gray-200 px-3 py-2 text-sm font-bold text-gray-800" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-gray-500">ประเภท</label>
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value as AdjustmentType);
                setNoDeduct(false);
              }}
              className="rounded-lg border-2 border-gray-200 px-3 py-2 text-sm font-bold text-gray-800"
            >
              <option value="OT">OT (บวกเงินเดือน — จ่ายงวดสิ้นเดือน)</option>
              <option value="ABSENCE">ขาดงาน (หักเงินเดือน)</option>
              <option value="LEAVE">ลา (หักเงินเดือน)</option>
              <option value="LATE">มาสาย (หักเงินเดือน)</option>
              {/* เงินเดือนล่วงหน้า (ADVANCE) is entered only via the payroll table's own column — see AdvanceCell — never here, to avoid double entries. */}
              <option value="HOLIDAY">ค่าทำงานวันหยุด (บวกเงินเดือน)</option>
              <option value="TRANSPORT_ADVANCE">ค่ารถเบิกล่วงหน้า (บวกเงินเดือน)</option>
              <option value="TRANSPORT_REPAY">ค่ารถเบิกคืน (บวกเงินเดือน)</option>
              <option value="OTHER_INCOME">เงินได้อื่นๆ (บวกเงินเดือน)</option>
              <option value="OTHER_DEDUCTION">หักอื่นๆ (หักเงินเดือน)</option>
              <option value="REWARD">ค่าเงินรางวัล (บวกเงินเดือน)</option>
              <option value="BACK_PAY">เงินจ่ายคืน (Back pay) (บวกเงินเดือน)</option>
              <option value="BONUS">โบนัส (บวกเงินเดือน)</option>
              <option value="OTHER_ADVANCE">เบิกล่วงหน้า ไม่ใช่เงินเดือน (หักเงินเดือน)</option>
              <option value="WELFARE_FUND">กองทุนสงเคราะห์ลูกจ้าง 0.25% (หักเงินเดือน)</option>
            </select>
          </div>
          {type === "LEAVE" && (
            <label className="flex items-center gap-1.5 pb-2 text-xs font-bold text-gray-600">
              <input type="checkbox" checked={noDeduct} onChange={(e) => setNoDeduct(e.target.checked)} />
              ลาไม่หักเงิน
            </label>
          )}
          {!(type === "LEAVE" && noDeduct) && (
            <div>
              <label className="mb-1 block text-xs font-bold text-gray-500">ยอดเงิน (บาท)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-28 rounded-lg border-2 border-gray-200 px-3 py-2 text-sm font-bold text-gray-800"
              />
            </div>
          )}
          <div className="flex-1 min-w-[150px]">
            <label className="mb-1 block text-xs font-bold text-gray-500">
              หมายเหตุ{type === "LEAVE" && noDeduct ? " (บังคับ — เหตุผลที่ไม่หัก)" : ""}
            </label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={type === "LEAVE" && noDeduct ? "เช่น ลาป่วยมีใบรับรองแพทย์" : undefined}
              className={`w-full rounded-lg border-2 px-3 py-2 text-sm text-gray-800 ${type === "LEAVE" && noDeduct ? "border-amber-300" : "border-gray-200"}`}
            />
          </div>
          <button onClick={save} disabled={saving} className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-extrabold text-white shadow-sm hover:bg-brand-700 disabled:opacity-50">
            บันทึก
          </button>
        </div>
        {error && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">ช่วงวันที่</label>
        <DateInput value={start} onChange={(v) => setStart(v)} className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800" />
        <span>-</span>
        <DateInput value={end} onChange={(v) => setEnd(v)} className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800" />
      </div>

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">วันที่</th>
                <th className="px-4 py-3">ชื่อ</th>
                <th className="px-4 py-3">ประเภท</th>
                <th className="px-4 py-3 text-right">ยอดเงิน</th>
                <th className="px-4 py-3">หมายเหตุ</th>
                <th className="px-4 py-3">บันทึกโดย</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-gray-400">
                    ยังไม่มีรายการในช่วงนี้
                  </td>
                </tr>
              ) : (
                entries.map((e) => (
                  <tr key={e.id} className="border-t border-gray-100">
                    <td className="px-4 py-2 tabular-nums text-gray-600">{formatDate(e.date)}</td>
                    <td className="px-4 py-2 font-bold text-gray-800">{e.employeeName}</td>
                    <td className="px-4 py-2">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${TYPE_BADGE[e.type]}`}>{TYPE_LABEL[e.type]}</span>
                    </td>
                    <td className="px-4 py-2 text-right font-extrabold">
                      {e.type === "LEAVE" && e.amount === 0 ? (
                        <span className="text-green-600">ไม่หักเงิน</span>
                      ) : (
                        <span className={ADDITIVE_TYPES.has(e.type) ? "text-purple-700" : "text-red-600"}>
                          {ADDITIVE_TYPES.has(e.type) ? "+" : "-"}
                          {e.amount.toLocaleString()} ฿
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-gray-500">{e.note ?? "-"}</td>
                    <td className="px-4 py-2 text-gray-500">{e.recordedByName}</td>
                    <td className="px-4 py-2 text-right">
                      <div className="flex justify-end gap-2">
                        <a
                          href={`/print/ot-leave?kind=branch&id=${e.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-full bg-gray-100 px-2 py-1 text-xs font-bold text-gray-600 hover:bg-gray-200"
                        >
                          🖨️ พิมพ์ใบ
                        </a>
                        <button onClick={() => remove(e.id)} className="rounded-full bg-red-50 px-2 py-1 text-xs font-bold text-red-600 hover:bg-red-100">
                          ลบ
                        </button>
                      </div>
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
