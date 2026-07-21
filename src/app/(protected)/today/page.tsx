"use client";

import { useCallback, useEffect, useState } from "react";

type ShiftStatus = "WORKING" | "OFF" | "AVAILABLE" | "NOT_SCHEDULED";

interface CoverageCell {
  branchId: string;
  branchName: string;
  required: number;
  actual: number;
  status: string;
  shortage: number;
}

interface StaffToday {
  id: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  status: ShiftStatus;
  branchName: string | null;
  fromOverride: boolean;
}

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

const statusLabel: Record<ShiftStatus, string> = {
  WORKING: "ทำงาน",
  OFF: "หยุด",
  AVAILABLE: "ว่าง",
  NOT_SCHEDULED: "ไม่เข้ากะ",
};

const weekdayLabel: Record<string, string> = {
  MON: "จันทร์", TUE: "อังคาร", WED: "พุธ", THU: "พฤหัส", FRI: "ศุกร์", SAT: "เสาร์", SUN: "อาทิตย์",
};

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export default function TodayPage() {
  const [date, setDate] = useState(todayStr());
  const [weekday, setWeekday] = useState<string>("");
  const [coverage, setCoverage] = useState<CoverageCell[]>([]);
  const [staff, setStaff] = useState<StaffToday[]>([]);
  const [available, setAvailable] = useState<string[]>([]);
  const [off, setOff] = useState<string[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [overrideValue, setOverrideValue] = useState("OFF");
  const [overrideNote, setOverrideNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/today?date=${date}`);
    const data = await res.json();
    if (res.ok) {
      setWeekday(data.weekday);
      setCoverage(data.coverage);
      setStaff(data.staff);
      setAvailable(data.available);
      setOff(data.off);
      setBranches(data.branches);
    }
    setLoading(false);
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveOverride(staffId: string) {
    setError(null);
    let status: ShiftStatus;
    let branchId: string | null = null;
    if (overrideValue.startsWith("B:")) {
      status = "WORKING";
      branchId = overrideValue.slice(2);
    } else {
      status = overrideValue as ShiftStatus;
    }
    const res = await fetch("/api/today", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ staffId, date, status, branchId, note: overrideNote || undefined }),
    });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setEditingId(null);
    setOverrideNote("");
    load();
  }

  const shortBranches = coverage.filter((c) => c.shortage > 0);

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold text-gray-800">เช็คสถานะรายวัน</h1>
      <p className="mb-4 text-sm text-gray-500">
        เลือกวันที่แล้วดูได้เลยว่าสาขาไหนขาดคน ใครว่าง ใครหยุด — กด &quot;แก้เฉพาะวันนี้&quot; ถ้าเกิดเหตุจริง เช่น ลาป่วย/สลับ
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm text-gray-600">วันที่</label>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
        {weekday && <span className="text-sm text-gray-500">({weekdayLabel[weekday]})</span>}
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${shortBranches.length > 0 ? "bg-orange-100 text-orange-700" : "bg-green-100 text-green-700"}`}>
          {shortBranches.length > 0 ? `ขาดคน ${shortBranches.length} สาขา` : "ครบทุกสาขา"}
        </span>
      </div>

      {error && <p className="mb-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h2 className="mb-2 text-lg font-semibold text-gray-800">สถานะสาขา</h2>
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left text-gray-500">
                  <tr>
                    <th className="px-4 py-2">สาขา</th>
                    <th className="px-4 py-2 text-center">ต้องการ</th>
                    <th className="px-4 py-2 text-center">มี</th>
                    <th className="px-4 py-2">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {coverage.map((c) => (
                    <tr key={c.branchId} className="border-t border-gray-100">
                      <td className="px-4 py-2">{c.branchName}</td>
                      <td className="px-4 py-2 text-center text-gray-500">{c.required}</td>
                      <td className="px-4 py-2 text-center text-gray-500">{c.actual}</td>
                      <td className="px-4 py-2">
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-medium ${
                            c.shortage > 0
                              ? "bg-orange-100 text-orange-700"
                              : c.actual > c.required
                                ? "bg-yellow-100 text-yellow-700"
                                : "bg-green-100 text-green-700"
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 space-y-2 text-sm">
              <p>
                <span className="font-medium text-yellow-700">ว่าง (เรียกไปแทนได้):</span>{" "}
                <span className="text-gray-600">{available.length > 0 ? available.join(", ") : "-"}</span>
              </p>
              <p>
                <span className="font-medium text-gray-700">หยุดวันนี้:</span>{" "}
                <span className="text-gray-600">{off.length > 0 ? off.join(", ") : "-"}</span>
              </p>
            </div>
          </div>

          <div>
            <h2 className="mb-2 text-lg font-semibold text-gray-800">รายคน</h2>
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left text-gray-500">
                  <tr>
                    <th className="px-4 py-2">ชื่อ</th>
                    <th className="px-4 py-2">วันนี้</th>
                    <th className="px-4 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {staff.map((s) => (
                    <tr key={s.id} className="border-t border-gray-100">
                      <td className="px-4 py-2">{s.name}</td>
                      <td className="px-4 py-2">
                        {s.status === "WORKING" ? (
                          <span className="text-green-700">{s.branchName}</span>
                        ) : (
                          <span className="text-gray-500">{statusLabel[s.status]}</span>
                        )}
                        {s.fromOverride && (
                          <span className="ml-1 rounded bg-purple-100 px-1 text-xs text-purple-700" title="แก้เฉพาะวันนี้">
                            แก้แล้ว
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right">
                        {editingId === s.id ? (
                          <div className="flex items-center justify-end gap-1">
                            <select value={overrideValue} onChange={(e) => setOverrideValue(e.target.value)} className="rounded border border-gray-300 px-1 py-1 text-xs">
                              <option value="OFF">หยุด</option>
                              <option value="AVAILABLE">ว่าง</option>
                              <option value="NOT_SCHEDULED">ไม่เข้ากะ</option>
                              {branches.map((b) => (
                                <option key={b.id} value={`B:${b.id}`}>{b.name}</option>
                              ))}
                            </select>
                            <input
                              placeholder="เหตุผล"
                              value={overrideNote}
                              onChange={(e) => setOverrideNote(e.target.value)}
                              className="w-20 rounded border border-gray-300 px-1 py-1 text-xs"
                            />
                            <button onClick={() => saveOverride(s.id)} className="rounded-full bg-brand-600 px-2 py-1 text-xs text-white">
                              บันทึก
                            </button>
                            <button onClick={() => setEditingId(null)} className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-600">
                              ยกเลิก
                            </button>
                          </div>
                        ) : (
                          <button onClick={() => setEditingId(s.id)} className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-600">
                            แก้เฉพาะวันนี้
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
