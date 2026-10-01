"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Weekday = "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
type ShiftStatus = "WORKING" | "OFF" | "AVAILABLE" | "NOT_SCHEDULED";
type ShiftLength = "FULL_DAY" | "HALF_DAY";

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
  allowedBranchIds: string[];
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
  shiftLength: ShiftLength;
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
  if (a.status === "WORKING") return a.shiftLength === "HALF_DAY" ? `H:${a.branchId}` : `B:${a.branchId}`;
  return a.status;
}

function cellClass(a: Assignment | undefined): string {
  if (!a || a.status === "NOT_SCHEDULED") return "bg-gray-50 text-gray-400";
  if (a.status === "OFF") return "bg-gray-300 font-bold text-gray-700";
  if (a.status === "AVAILABLE") return "bg-yellow-100 font-bold text-yellow-800";
  if (a.status === "WORKING" && a.shiftLength === "HALF_DAY") return "bg-teal-100 font-bold text-teal-800";
  return "bg-green-100 font-bold text-green-800";
}

const LEGEND = [
  { label: "มีงาน (ชื่อสาขา)", cls: "bg-green-100 text-green-800" },
  { label: "PT ครึ่งวัน (15:00-ปิดร้าน)", cls: "bg-teal-100 text-teal-800" },
  { label: "หยุด", cls: "bg-gray-300 text-gray-700" },
  { label: "ว่าง เรียกได้", cls: "bg-yellow-100 text-yellow-800" },
  { label: "ไม่เข้ากะ", cls: "bg-gray-50 text-gray-400 border border-gray-200" },
  { label: "ขาดคน", cls: "bg-orange-500 text-white" },
  { label: "คนเกิน", cls: "bg-blue-100 text-blue-700" },
];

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
    let shiftLength: ShiftLength = "FULL_DAY";
    if (value.startsWith("B:")) {
      status = "WORKING";
      branchId = value.slice(2);
    } else if (value.startsWith("H:")) {
      status = "WORKING";
      branchId = value.slice(2);
      shiftLength = "HALF_DAY";
    } else {
      status = value as ShiftStatus;
    }
    const key = `${s.id}:${day}`;
    setSavingKey(key);
    setError(null);
    const res = await fetch("/api/shifts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ staffId: s.id, day, status, branchId, shiftLength }),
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
      next.push({ staffId: s.id, day, status, branchId, shiftLength });
      return next;
    });
    const fresh = await fetch("/api/shifts").then((r) => r.json());
    setCoverage(fresh.coverage);
  }

  function optionsFor(s: StaffItem): BranchItem[] {
    if (s.employeeType === "ROTATING") {
      return branches.filter((b) => b.canRotate || b.id === s.branchId || s.allowedBranchIds.includes(b.id));
    }
    // FIXED and PART_TIME: home branch + whichever branches they're explicitly allowed at.
    return branches.filter((b) => b.id === s.branchId || s.allowedBranchIds.includes(b.id));
  }

  const totalShortage = useMemo(() => {
    if (!coverage) return 0;
    return WEEKDAYS.reduce((sum, d) => sum + coverage[d].reduce((s2, c) => s2 + (c.shortage > 0 ? 1 : 0), 0), 0);
  }, [coverage]);

  if (loading) return <p className="text-gray-400">กำลังโหลด...</p>;

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">ตารางเวรประจำสัปดาห์</h1>
      <p className="mb-3 text-sm text-gray-500">
        เลือกสาขา/หยุด/ว่าง/ไม่เข้ากะ ในแต่ละช่อง — ตารางสถานะด้านล่างคำนวณสดทันที
        (พนักงาน Part-time จัดกะแยกที่หน้า &quot;จัดกะพนักงาน Part-time&quot; แต่ยังนับรวมในตารางสถานะด้านล่าง)
      </p>

      <div className="mb-4 flex flex-wrap gap-2">
        {LEGEND.map((l) => (
          <span key={l.label} className={`rounded-full px-3 py-1 text-xs font-bold ${l.cls}`}>{l.label}</span>
        ))}
      </div>

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}

      <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-3 py-3">ชื่อ</th>
              <th className="px-2 py-3">ประเภท</th>
              {WEEKDAYS.map((d) => (
                <th key={d} className={`px-2 py-3 ${d === "SAT" || d === "SUN" ? "bg-amber-50 text-amber-700" : ""}`}>{dayLabel[d]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {staff.filter((s) => s.employeeType !== "PART_TIME").map((s) => (
              <tr key={s.id} className="border-t border-gray-100">
                <td className="whitespace-nowrap px-3 py-1 font-bold text-gray-800">{s.name}</td>
                <td className="px-2 py-1 text-center">
                  <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${s.employeeType === "ROTATING" ? "bg-blue-100 text-blue-700" : s.employeeType === "PART_TIME" ? "bg-amber-100 text-amber-700" : "bg-gray-100 text-gray-500"}`}>
                    {typeShort[s.employeeType]}
                  </span>
                </td>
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
                        {s.employeeType === "PART_TIME" &&
                          optionsFor(s).map((b) => (
                            <option key={`half-${b.id}`} value={`H:${b.id}`}>
                              {b.name} (ครึ่งวัน 15:00-ปิด)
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
          <h2 className="mb-1 mt-8 text-lg font-bold text-gray-800">สถานะประจำสัปดาห์ (คำนวณสด)</h2>
          <p className="mb-3 text-sm text-gray-600">
            จำนวนช่องที่ขาดคนทั้งสัปดาห์:{" "}
            <span className={`rounded-full px-3 py-0.5 text-sm font-extrabold ${totalShortage > 0 ? "bg-orange-500 text-white" : "bg-green-500 text-white"}`}>
              {totalShortage}
            </span>
          </p>
          <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-3 py-3">สาขา</th>
                  {WEEKDAYS.map((d) => (
                    <th key={d} className={`px-2 py-3 text-center ${d === "SAT" || d === "SUN" ? "bg-amber-50 text-amber-700" : ""}`}>{dayLabel[d]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {coverage.MON.map((_, idx) => {
                  const branchName = coverage.MON[idx].branchName;
                  return (
                    <tr key={branchName} className="border-t border-gray-100">
                      <td className="whitespace-nowrap px-3 py-1 font-bold text-gray-800">{branchName}</td>
                      {WEEKDAYS.map((d) => {
                        const c = coverage[d][idx];
                        const zeroRequired = c.required === 0 && c.actual === 0;
                        return (
                          <td
                            key={d}
                            className={`px-2 py-1 text-center text-xs font-bold ${
                              zeroRequired
                                ? "text-gray-300"
                                : c.shortage > 0
                                  ? "bg-orange-500 text-white"
                                  : c.actual > c.required
                                    ? "bg-blue-100 text-blue-700"
                                    : "bg-green-50 text-green-700"
                            }`}
                          >
                            {zeroRequired ? "-" : `${c.actual}/${c.required} ${c.status}`}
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
