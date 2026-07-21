"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Weekday = "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
type ShiftStatus = "WORKING" | "OFF" | "AVAILABLE" | "NOT_SCHEDULED";

const WEEKDAYS: Weekday[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const dayLabel: Record<Weekday, string> = {
  MON: "จันทร์", TUE: "อังคาร", WED: "พุธ", THU: "พฤหัส", FRI: "ศุกร์", SAT: "เสาร์", SUN: "อาทิตย์",
};

interface StaffItem {
  id: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  branchId: string | null;
  canWorkAlone: boolean;
  ptAllowedBranchIds: string[];
}

interface BranchItem {
  id: string;
  code: string;
  name: string;
  canRotate: boolean;
}

interface Assignment {
  staffId: string;
  day: Weekday;
  status: ShiftStatus;
  branchId: string | null;
}

interface CoverageCell {
  branchId: string;
  branchName: string;
  required: number;
  actual: number;
  status: string;
  shortage: number;
}

const typeShort: Record<StaffItem["employeeType"], string> = { ROTATING: "1", FIXED: "2", PART_TIME: "PT" };

function cellValue(a: Assignment | undefined): string {
  if (!a || a.status === "NOT_SCHEDULED") return "NOT_SCHEDULED";
  if (a.status === "WORKING") return `B:${a.branchId}`;
  return a.status;
}

function cellClass(a: Assignment | undefined): string {
  if (!a || a.status === "NOT_SCHEDULED") return "bg-gray-50 text-gray-400";
  if (a.status === "OFF") return "bg-gray-200 text-gray-600";
  if (a.status === "AVAILABLE") return "bg-yellow-50 text-yellow-700";
  return "bg-green-50 text-green-800";
}

export default function ShiftsPage() {
  const [staff, setStaff] = useState<StaffItem[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [coverage, setCoverage] = useState<Record<Weekday, CoverageCell[]> | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/shifts");
    const data = await res.json();
    if (res.ok) {
      setStaff(data.staff);
      setBranches(data.branches);
      setAssignments(data.assignments);
      setCoverage(data.coverage);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const byStaffDay = useMemo(() => {
    const m = new Map<string, Assignment>();
    for (const a of assignments) m.set(`${a.staffId}:${a.day}`, a);
    return m;
  }, [assignments]);

  async function setCell(s: StaffItem, day: Weekday, value: string) {
    let status: ShiftStatus;
    let branchId: string | null = null;
    if (value.startsWith("B:")) {
      status = "WORKING";
      branchId = value.slice(2);
    } else {
      status = value as ShiftStatus;
    }
    const key = `${s.id}:${day}`;
    setSavingKey(key);
    setError(null);
    const res = await fetch("/api/shifts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ staffId: s.id, day, status, branchId }),
    });
    setSavingKey(null);
    if (!res.ok) {
      const data = await res.json();
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    // Update locally, then refresh coverage from server
    setAssignments((prev) => {
      const next = prev.filter((a) => !(a.staffId === s.id && a.day === day));
      next.push({ staffId: s.id, day, status, branchId });
      return next;
    });
    const fresh = await fetch("/api/shifts").then((r) => r.json());
    setCoverage(fresh.coverage);
  }

  function optionsFor(s: StaffItem): BranchItem[] {
    if (s.employeeType === "ROTATING") {
      return branches.filter((b) => b.canRotate || b.id === s.branchId);
    }
    if (s.employeeType === "PART_TIME") {
      return branches.filter((b) => b.id === s.branchId || s.ptAllowedBranchIds.includes(b.id));
    }
    return branches.filter((b) => b.id === s.branchId);
  }

  const totalShortage = useMemo(() => {
    if (!coverage) return 0;
    return WEEKDAYS.reduce((sum, d) => sum + coverage[d].reduce((s2, c) => s2 + (c.shortage > 0 ? 1 : 0), 0), 0);
  }, [coverage]);

  if (loading) return <p className="text-gray-400">กำลังโหลด...</p>;

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold text-gray-800">ตารางเวรประจำสัปดาห์</h1>
      <p className="mb-4 text-sm text-gray-500">
        เลือกสาขา/หยุด/ว่าง/ไม่เข้ากะ ในแต่ละช่อง — ตารางสถานะด้านล่างคำนวณสดทันที
      </p>

      {error && <p className="mb-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>}

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-500">
            <tr>
              <th className="px-3 py-2">ชื่อ</th>
              <th className="px-2 py-2">ประเภท</th>
              {WEEKDAYS.map((d) => (
                <th key={d} className="px-2 py-2">{dayLabel[d]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {staff.map((s) => (
              <tr key={s.id} className="border-t border-gray-100">
                <td className="whitespace-nowrap px-3 py-1 font-medium">{s.name}</td>
                <td className="px-2 py-1 text-center text-xs text-gray-500">{typeShort[s.employeeType]}</td>
                {WEEKDAYS.map((d) => {
                  const a = byStaffDay.get(`${s.id}:${d}`);
                  const key = `${s.id}:${d}`;
                  return (
                    <td key={d} className="px-1 py-1">
                      <select
                        value={cellValue(a)}
                        disabled={savingKey === key}
                        onChange={(e) => setCell(s, d, e.target.value)}
                        className={`w-full rounded border border-gray-200 px-1 py-1 text-xs disabled:opacity-50 ${cellClass(a)}`}
                      >
                        <option value="NOT_SCHEDULED">ไม่เข้ากะ</option>
                        <option value="OFF">หยุด</option>
                        <option value="AVAILABLE">ว่าง</option>
                        {optionsFor(s).map((b) => (
                          <option key={b.id} value={`B:${b.id}`}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {coverage && (
        <>
          <h2 className="mb-1 mt-8 text-lg font-semibold text-gray-800">สถานะประจำสัปดาห์ (คำนวณสด)</h2>
          <p className="mb-3 text-sm text-gray-500">
            จำนวนช่องที่ขาดคนทั้งสัปดาห์:{" "}
            <span className={totalShortage > 0 ? "font-bold text-red-600" : "font-bold text-green-600"}>{totalShortage}</span>
          </p>
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-gray-500">
                <tr>
                  <th className="px-3 py-2">สาขา</th>
                  {WEEKDAYS.map((d) => (
                    <th key={d} className="px-2 py-2 text-center">{dayLabel[d]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {coverage.MON.map((_, idx) => {
                  const branchName = coverage.MON[idx].branchName;
                  return (
                    <tr key={branchName} className="border-t border-gray-100">
                      <td className="whitespace-nowrap px-3 py-1">{branchName}</td>
                      {WEEKDAYS.map((d) => {
                        const c = coverage[d][idx];
                        return (
                          <td
                            key={d}
                            className={`px-2 py-1 text-center text-xs font-medium ${
                              c.shortage > 0
                                ? "bg-orange-100 text-orange-700"
                                : c.actual > c.required
                                  ? "bg-yellow-50 text-yellow-700"
                                  : "text-green-700"
                            }`}
                          >
                            {c.actual}/{c.required} {c.status}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
