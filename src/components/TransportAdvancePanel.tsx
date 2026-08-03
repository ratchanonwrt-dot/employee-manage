"use client";

import { useEffect, useState } from "react";

interface Entry {
  id: string;
  amount: number;
  coverStart: string;
  coverEnd: string;
  note: string | null;
  recordedByName: string;
}

export default function TransportAdvancePanel({
  employeeId,
  canEdit,
  actual,
  alreadyAdvanced,
  shortfall,
  onRefresh,
}: {
  employeeId: string;
  canEdit: boolean;
  actual: number;
  alreadyAdvanced: number;
  shortfall: number;
  onRefresh: () => void;
}) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState("");
  const [coverStart, setCoverStart] = useState("");
  const [coverEnd, setCoverEnd] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const res = await fetch(`/api/staff/${employeeId}/transport-advances`);
    const data = await res.json();
    setEntries(res.ok ? data.entries : []);
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employeeId]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!amount || !coverStart || !coverEnd) {
      setError("กรอกจำนวนเงินและช่วงวันที่ให้ครบ");
      return;
    }
    setSaving(true);
    const res = await fetch(`/api/staff/${employeeId}/transport-advances`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: Number(amount), coverStart, coverEnd, note: note || undefined }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setAmount("");
    setCoverStart("");
    setCoverEnd("");
    setNote("");
    await load();
    onRefresh();
  }

  async function handleDelete(entryId: string) {
    if (!confirm("ลบรายการค่ารถล่วงหน้านี้?")) return;
    await fetch(`/api/staff/${employeeId}/transport-advances/${entryId}`, { method: "DELETE" });
    await load();
    onRefresh();
  }

  return (
    <div className="space-y-4 rounded-xl bg-teal-50 p-4">
      <div className="grid grid-cols-1 gap-3 text-center sm:grid-cols-3">
        <div>
          <p className="text-xs font-bold text-gray-500">ค่ารถจริงช่วงนี้</p>
          <p className="text-lg font-extrabold text-gray-800">{actual.toLocaleString()} ฿</p>
        </div>
        <div>
          <p className="text-xs font-bold text-gray-500">หัก: จ่ายล่วงหน้าไปแล้ว</p>
          <p className="text-lg font-extrabold text-blue-700">{alreadyAdvanced.toLocaleString()} ฿</p>
        </div>
        <div>
          <p className="text-xs font-bold text-gray-500">ต้องจ่ายเพิ่ม</p>
          <p className={`text-lg font-extrabold ${shortfall > 0 ? "text-red-600" : "text-green-600"}`}>
            {shortfall > 0 ? `${shortfall.toLocaleString()} ฿` : "จ่ายครบแล้ว"}
          </p>
        </div>
      </div>

      <div>
        <p className="mb-1 text-xs font-bold text-gray-500">ประวัติค่ารถล่วงหน้าที่บันทึกไว้ (ทั้งหมด)</p>
        {loading ? (
          <p className="text-xs text-gray-400">กำลังโหลด...</p>
        ) : !entries || entries.length === 0 ? (
          <p className="text-xs text-gray-400">ยังไม่มีรายการ</p>
        ) : (
          <ul className="space-y-1">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs">
                <span className="font-bold text-gray-800">{e.amount.toLocaleString()} ฿</span>
                <span className="text-gray-500">
                  ({e.coverStart} ถึง {e.coverEnd})
                </span>
                {e.note && <span className="text-gray-400">— {e.note}</span>}
                <span className="ml-auto text-gray-400">โดย {e.recordedByName}</span>
                {canEdit && (
                  <button onClick={() => handleDelete(e.id)} className="rounded-full bg-red-50 px-2 py-0.5 font-bold text-red-600 hover:bg-red-100">
                    ลบ
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {canEdit && (
        <form onSubmit={handleAdd} className="flex flex-wrap items-end gap-2">
          <div>
            <label className="block text-xs font-bold text-gray-500">จำนวนเงิน (บาท)</label>
            <input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className="w-28 rounded-lg border border-gray-300 px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500">ตั้งแต่วันที่</label>
            <input type="date" value={coverStart} onChange={(e) => setCoverStart(e.target.value)} className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500">ถึงวันที่</label>
            <input type="date" value={coverEnd} onChange={(e) => setCoverEnd(e.target.value)} className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm" />
          </div>
          <div className="flex-1">
            <label className="block text-xs font-bold text-gray-500">หมายเหตุ (ถ้ามี)</label>
            <input value={note} onChange={(e) => setNote(e.target.value)} className="w-full rounded-lg border border-gray-300 px-2 py-1.5 text-sm" />
          </div>
          <button type="submit" disabled={saving} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50">
            + บันทึกว่าจ่ายไปแล้ว
          </button>
        </form>
      )}
      {error && <p className="text-xs font-bold text-red-600">{error}</p>}
    </div>
  );
}
