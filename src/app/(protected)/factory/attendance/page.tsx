"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Status = "WORKING" | "OFF" | "LEAVE" | null;
type Position = "PACKING" | "MACHINE" | "STOCK" | "RECIPE" | "OFFICER";

interface AttendanceRow {
  id: string;
  name: string;
  position: Position;
  roomNumber: string | null;
  status: Status;
  otHours: number;
  otAmount: number;
  note: string | null;
}

const positionLabel: Record<Position, string> = {
  PACKING: "Packing",
  MACHINE: "Machine",
  STOCK: "Stock",
  RECIPE: "Recipe",
  OFFICER: "Officer",
};

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export default function FactoryAttendancePage() {
  const [date, setDate] = useState(todayStr());
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusValue, setStatusValue] = useState<Status>("WORKING");
  const [otHoursValue, setOtHoursValue] = useState("0");
  const [otAmountValue, setOtAmountValue] = useState("0");
  const [noteValue, setNoteValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/factory/attendance?date=${date}`);
    const data = await res.json();
    if (res.ok) setRows(data.employees);
    setLoading(false);
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  function startEdit(row: AttendanceRow) {
    setEditingId(row.id);
    setStatusValue(row.status ?? "WORKING");
    setOtHoursValue(String(row.otHours ?? 0));
    setOtAmountValue(String(row.otAmount ?? 0));
    setNoteValue(row.note ?? "");
  }

  async function save(employeeId: string) {
    setError(null);
    const res = await fetch("/api/factory/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employeeId,
        date,
        status: statusValue ?? "WORKING",
        otHours: otHoursValue ? Number(otHoursValue) : 0,
        otAmount: otAmountValue ? Number(otAmountValue) : 0,
        note: noteValue || undefined,
      }),
    });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setEditingId(null);
    load();
  }

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">เวลาทำงาน/OT/วันลา พนักงานโรงงาน</h1>
      <p className="mb-4 text-sm text-gray-500">
        เลือกวันที่แล้วบันทึกว่าใครทำงาน/หยุด/ลา — ถ้ามี OT ให้กรอกยอดเงิน OT ที่ได้ (บาท) โดยตรง — บันทึกแล้วปริ้นใบ OT/ใบลาให้ HR ได้เลย
      </p>

      <div className="mb-4 flex items-center gap-3">
        <label className="text-sm font-bold text-gray-700">วันที่</label>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none" />
      </div>

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">ชื่อ</th>
                <th className="px-4 py-3">ตำแหน่ง</th>
                <th className="px-4 py-3">ห้อง</th>
                <th className="px-4 py-3">สถานะวันนี้</th>
                <th className="px-4 py-3 text-center">OT</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-gray-400">
                    ยังไม่มีพนักงานโรงงาน
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100">
                    <td className="px-4 py-2 font-bold text-gray-800">{r.name}</td>
                    <td className="px-4 py-2 text-gray-500">{positionLabel[r.position]}</td>
                    <td className="px-4 py-2 text-gray-500">{r.roomNumber ?? "-"}</td>
                    <td className="px-4 py-2">
                      {r.status === "WORKING" ? (
                        <span className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-800">ทำงาน</span>
                      ) : r.status === "OFF" ? (
                        <span className="rounded-full bg-gray-200 px-2.5 py-1 text-xs font-bold text-gray-600">ขาดงาน (หักเงิน)</span>
                      ) : r.status === "LEAVE" ? (
                        <span className="rounded-full bg-blue-100 px-2.5 py-1 text-xs font-bold text-blue-700">ลา (ไม่หักเงิน)</span>
                      ) : (
                        <span className="text-xs text-gray-300">ยังไม่บันทึก</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-center text-gray-500">
                      {r.otAmount > 0 ? (
                        <span className="rounded-full bg-purple-100 px-2 py-0.5 text-xs font-bold text-purple-700">
                          +{r.otAmount.toLocaleString()} ฿{r.otHours > 0 ? ` (${r.otHours} ชม.)` : ""}
                        </span>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      {editingId === r.id ? (
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          <select value={statusValue ?? "WORKING"} onChange={(e) => setStatusValue(e.target.value as Status)} className="rounded border border-gray-300 px-1 py-1 text-xs">
                            <option value="WORKING">ทำงาน</option>
                            <option value="OFF">ขาดงาน (หักเงิน)</option>
                            <option value="LEAVE">ลา (ไม่หักเงิน)</option>
                          </select>
                          <input
                            type="number"
                            min={0}
                            step="1"
                            placeholder="OT (บาท)"
                            value={otAmountValue}
                            onChange={(e) => setOtAmountValue(e.target.value)}
                            className="w-20 rounded border border-gray-300 px-1 py-1 text-xs"
                            title="ยอด OT (บาท)"
                          />
                          <input
                            type="number"
                            min={0}
                            max={24}
                            step="0.5"
                            placeholder="ชม."
                            value={otHoursValue}
                            onChange={(e) => setOtHoursValue(e.target.value)}
                            className="w-14 rounded border border-gray-300 px-1 py-1 text-xs"
                            title="ชั่วโมง OT (ไม่บังคับ, ไว้แสดงบนใบ OT เท่านั้น)"
                          />
                          <input placeholder="หมายเหตุ" value={noteValue} onChange={(e) => setNoteValue(e.target.value)} className="w-20 rounded border border-gray-300 px-1 py-1 text-xs" />
                          <button onClick={() => save(r.id)} className="rounded-full bg-brand-600 px-2 py-1 text-xs text-white">
                            บันทึก
                          </button>
                          <button onClick={() => setEditingId(null)} className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-600">
                            ยกเลิก
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          {(r.otAmount > 0 || r.status === "LEAVE") && (
                            <Link
                              href={`/print/ot-leave?kind=factory&employeeId=${r.id}&date=${date}`}
                              target="_blank"
                              className="rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-700 hover:bg-amber-200"
                            >
                              🖨️ พิมพ์ใบ
                            </Link>
                          )}
                          <button onClick={() => startEdit(r)} className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-600">
                            บันทึกวันนี้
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
