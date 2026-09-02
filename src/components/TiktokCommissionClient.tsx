"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";

interface Entry {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  salesAmount: number;
  commissionAmount: number;
  note: string | null;
  recordedByName: string;
  approved: boolean;
  approvedByName: string | null;
}

interface EmployeeOption {
  id: string;
  name: string;
}

// Mirror of the server-side formula in /api/tiktok-commissions — preview only,
// the stored amount is always computed server-side.
const EXPORT_FEE_RATE = 0.2;
const COMMISSION_RATE = 0.03;
function previewCommission(salesAmount: number): number {
  return Math.round(salesAmount * (1 - EXPORT_FEE_RATE) * COMMISSION_RATE);
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}
function today() {
  return new Date().toISOString().slice(0, 10);
}

export default function TiktokCommissionClient({ canRecord, canApprove }: { canRecord: boolean; canApprove: boolean }) {
  const [month, setMonth] = useState(currentMonth());
  const [entries, setEntries] = useState<Entry[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [employeeId, setEmployeeId] = useState("");
  const [date, setDate] = useState(today());
  const [salesAmount, setSalesAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/tiktok-commissions?month=${month}`);
    const data = await res.json();
    if (res.ok) {
      setEntries(data.entries);
      setEmployees(data.employees);
    } else {
      setError(data.error ?? "โหลดข้อมูลไม่สำเร็จ");
      setEntries([]);
    }
    setLoading(false);
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const res = await fetch("/api/tiktok-commissions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeId, date, salesAmount: Number(salesAmount), note: note || undefined }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setSalesAmount("");
    setNote("");
    load();
  }

  async function setApproved(id: string, approved: boolean) {
    setBusyId(id);
    const res = await fetch(`/api/tiktok-commissions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approved }),
    });
    setBusyId(null);
    if (!res.ok) {
      const data = await res.json();
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    load();
  }

  async function handleDelete(entry: Entry) {
    if (!confirm(`ยืนยันลบรายการ live ของ "${entry.employeeName}" วันที่ ${entry.date}?`)) return;
    setBusyId(entry.id);
    const res = await fetch(`/api/tiktok-commissions/${entry.id}`, { method: "DELETE" });
    setBusyId(null);
    if (!res.ok) {
      const data = await res.json();
      setError(data.error ?? "ลบไม่สำเร็จ");
      return;
    }
    load();
  }

  const approvedEntries = entries.filter((e) => e.approved);
  const pendingCount = entries.length - approvedEntries.length;
  const approvedCommissionTotal = approvedEntries.reduce((sum, e) => sum + e.commissionAmount, 0);
  const perEmployee = new Map<string, { name: string; sales: number; commission: number; count: number }>();
  for (const e of approvedEntries) {
    const t = perEmployee.get(e.employeeId) ?? { name: e.employeeName, sales: 0, commission: 0, count: 0 };
    t.sales += e.salesAmount;
    t.commission += e.commissionAmount;
    t.count += 1;
    perEmployee.set(e.employeeId, t);
  }
  const perEmployeeRows = Array.from(perEmployee.values()).sort((a, b) => b.commission - a.commission);

  const salesNum = Number(salesAmount) || 0;

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">ค่าคอม TikTok (live ขายของ)</h1>
      <p className="mb-4 text-sm text-gray-500">
        ค่าคอม = (ยอดขาย − 20% ค่าส่งออก) × 3% — บันทึกยอดต่อรอบ live แล้วให้ Manager/HR กด approve ยืนยันว่า live จริงยอดตรง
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

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-gray-400">ค่าคอมที่ approve แล้ว (เดือนนี้)</p>
          <p className="mt-1 text-2xl font-extrabold text-gray-800">{approvedCommissionTotal.toLocaleString()} ฿</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-gray-400">รอ approve</p>
          <p className={clsx("mt-1 text-2xl font-extrabold", pendingCount > 0 ? "text-orange-600" : "text-gray-800")}>{pendingCount} รายการ</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-gray-400">จำนวน live ทั้งหมด (เดือนนี้)</p>
          <p className="mt-1 text-2xl font-extrabold text-gray-800">{entries.length} รายการ</p>
        </div>
      </div>

      {canRecord && (
        <form onSubmit={handleAdd} className="mb-4 grid grid-cols-2 gap-3 rounded-2xl border border-gray-200 bg-white p-4 md:grid-cols-5">
          <select required value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
            <option value="">-- พนักงานที่ live --</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </select>
          <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
          <input
            type="number"
            min={0}
            step="0.01"
            required
            placeholder="ยอดขาย (บาท)"
            value={salesAmount}
            onChange={(e) => setSalesAmount(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
          />
          <input placeholder="หมายเหตุ" value={note} onChange={(e) => setNote(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
          <button type="submit" disabled={saving} className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
            {saving ? "กำลังบันทึก..." : "บันทึกยอด live"}
          </button>
          {salesNum > 0 && (
            <p className="col-span-full text-xs font-bold text-gray-500">
              หลังหักค่าส่งออก 20% = {(salesNum * (1 - EXPORT_FEE_RATE)).toLocaleString()} ฿ → ค่าคอม 3% ={" "}
              <span className="text-brand-700">{previewCommission(salesNum).toLocaleString()} ฿</span>
            </p>
          )}
        </form>
      )}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">วันที่</th>
                <th className="px-3 py-3">พนักงานที่ live</th>
                <th className="px-3 py-3 text-right">ยอดขาย</th>
                <th className="px-3 py-3 text-right">หลังหักส่งออก 20%</th>
                <th className="bg-brand-50 px-3 py-3 text-right text-brand-700">ค่าคอม 3%</th>
                <th className="px-3 py-3">สถานะ</th>
                <th className="px-3 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-gray-400">
                    ยังไม่มีรายการ live เดือนนี้
                  </td>
                </tr>
              ) : (
                entries.map((e) => (
                  <tr key={e.id} className="border-t border-gray-100">
                    <td className="px-4 py-2 font-bold text-gray-700">{e.date}</td>
                    <td className="px-3 py-2 text-gray-700">
                      {e.employeeName}
                      {e.note && <p className="text-[11px] text-gray-400">{e.note}</p>}
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-gray-700">{e.salesAmount.toLocaleString()} ฿</td>
                    <td className="px-3 py-2 text-right text-gray-500">{(e.salesAmount * (1 - EXPORT_FEE_RATE)).toLocaleString()} ฿</td>
                    <td className="bg-brand-50 px-3 py-2 text-right font-extrabold text-brand-700">{e.commissionAmount.toLocaleString()} ฿</td>
                    <td className="px-3 py-2">
                      {e.approved ? (
                        <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">✅ {e.approvedByName}</span>
                      ) : (
                        <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-700">⏳ รอ approve</span>
                      )}
                      <p className="mt-0.5 text-[11px] text-gray-400">บันทึกโดย {e.recordedByName}</p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      {canApprove && !e.approved && (
                        <button
                          onClick={() => setApproved(e.id, true)}
                          disabled={busyId === e.id}
                          className="rounded-full bg-green-600 px-3 py-1 text-xs font-bold text-white disabled:opacity-50"
                        >
                          ✅ Approve
                        </button>
                      )}
                      {canApprove && e.approved && (
                        <button
                          onClick={() => setApproved(e.id, false)}
                          disabled={busyId === e.id}
                          className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-500 disabled:opacity-50"
                        >
                          ยกเลิก approve
                        </button>
                      )}
                      {canRecord && !e.approved && (
                        <button
                          onClick={() => handleDelete(e)}
                          disabled={busyId === e.id}
                          className="ml-2 rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-600 disabled:opacity-50"
                        >
                          ลบ
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {perEmployeeRows.length > 0 && (
        <div className="mt-6 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="bg-brand-600 px-4 py-3 text-sm font-extrabold text-white">สรุปค่าคอมต่อคน (เฉพาะที่ approve แล้ว) — เดือน {month}</div>
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-2">พนักงาน</th>
                <th className="px-3 py-2 text-center">จำนวน live</th>
                <th className="px-3 py-2 text-right">ยอดขายรวม</th>
                <th className="px-3 py-2 text-right">ค่าคอมรวม</th>
              </tr>
            </thead>
            <tbody>
              {perEmployeeRows.map((r) => (
                <tr key={r.name} className="border-t border-gray-100">
                  <td className="px-4 py-2 font-bold text-gray-800">{r.name}</td>
                  <td className="px-3 py-2 text-center text-gray-600">{r.count}</td>
                  <td className="px-3 py-2 text-right text-gray-600">{r.sales.toLocaleString()} ฿</td>
                  <td className="px-3 py-2 text-right font-extrabold text-brand-700">{r.commission.toLocaleString()} ฿</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-300 bg-gray-50">
                <td colSpan={3} className="px-4 py-3 text-right font-bold text-gray-700">
                  รวมทั้งหมด
                </td>
                <td className="bg-brand-100 px-3 py-3 text-right font-extrabold text-brand-800">{approvedCommissionTotal.toLocaleString()} ฿</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
