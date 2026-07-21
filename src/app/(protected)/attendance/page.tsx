"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";

interface Row {
  id: string;
  name: string;
  branch: { code: string; name: string } | null;
  status: "PRESENT" | "LEAVE" | "ABSENT";
  note: string | null;
}

const statusLabel: Record<Row["status"], string> = {
  PRESENT: "มา",
  LEAVE: "ลา",
  ABSENT: "ขาด",
};

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export default function AttendancePage() {
  const [date, setDate] = useState(todayStr());
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/attendance?date=${date}`)
      .then((res) => res.json())
      .then((data) => setRows(data.rows ?? []))
      .finally(() => setLoading(false));
  }, [date]);

  async function setStatus(staffId: string, status: Row["status"]) {
    setSavingId(staffId);
    const res = await fetch("/api/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ staffId, date, status }),
    });
    setSavingId(null);
    if (res.ok) {
      setRows((prev) => prev.map((r) => (r.id === staffId ? { ...r, status } : r)));
    }
  }

  return (
    <div>
      <h1 className="mb-6 text-xl font-bold text-gray-800">เช็คชื่อ/ลาประจำวัน</h1>

      <div className="mb-4 flex items-center gap-3">
        <label className="text-sm text-gray-600">วันที่</label>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-500">
            <tr>
              <th className="px-4 py-2">ชื่อ</th>
              <th className="px-4 py-2">สาขา</th>
              <th className="px-4 py-2">สถานะวันนี้</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={3} className="px-4 py-4 text-center text-gray-400">
                  กำลังโหลด...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-4 py-4 text-center text-gray-400">
                  ไม่พบพนักงาน
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-t border-gray-100">
                  <td className="px-4 py-2">{r.name}</td>
                  <td className="px-4 py-2 text-gray-500">{r.branch ? `${r.branch.code} — ${r.branch.name}` : "ทุกสาขา"}</td>
                  <td className="px-4 py-2">
                    <div className="flex gap-2">
                      {(["PRESENT", "LEAVE", "ABSENT"] as const).map((s) => (
                        <button
                          key={s}
                          disabled={savingId === r.id}
                          onClick={() => setStatus(r.id, s)}
                          className={clsx(
                            "rounded-full px-3 py-1 text-xs font-medium disabled:opacity-50",
                            r.status === s
                              ? s === "PRESENT"
                                ? "bg-green-100 text-green-700"
                                : s === "LEAVE"
                                  ? "bg-amber-100 text-amber-700"
                                  : "bg-red-100 text-red-700"
                              : "bg-gray-100 text-gray-500"
                          )}
                        >
                          {statusLabel[s]}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
