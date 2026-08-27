"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

interface BranchDay {
  name: string;
  days: number;
}

interface MonthSummary {
  month: string;
  workDays: number;
  offDays: number;
  availableDays: number;
  otDays: number;
  holidayDays: number;
  basePay: number;
  otPay: number;
  holidayPay: number;
  transportTotal: number;
  totalPay: number;
  minDaysOff: number;
  offDeficit: number;
  branches: BranchDay[];
  /** Both branch periods for this month are closed — the figures shown are the
   * frozen, actually-paid amounts, not a live estimate from today's salary. */
  closed: boolean;
}

interface EmployeeInfo {
  id: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  salary: number;
}

const typeLabel: Record<EmployeeInfo["employeeType"], string> = {
  ROTATING: "1 — หอ (สลับสาขาได้)",
  FIXED: "2 — อยู่นอก (ตายตัว)",
  PART_TIME: "PT — พาร์ทไทม์",
};

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function defaultMonths() {
  const now = currentMonth();
  return [shiftMonth(now, -2), shiftMonth(now, -1), now];
}

export default function EmployeeDetailPage() {
  const params = useParams<{ id: string }>();
  const [months, setMonths] = useState<string[]>(defaultMonths());
  const [employee, setEmployee] = useState<EmployeeInfo | null>(null);
  const [data, setData] = useState<MonthSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/staff/${params.id}/summary?months=${months.join(",")}`);
    const json = await res.json();
    if (res.ok) {
      setEmployee(json.employee);
      setData(json.months);
    } else {
      setError(json.error ?? "โหลดข้อมูลไม่สำเร็จ");
    }
    setLoading(false);
  }, [params.id, months]);

  useEffect(() => {
    load();
  }, [load]);

  function addMonth(month: string) {
    if (!months.includes(month)) setMonths((prev) => [...prev, month].sort());
  }
  function removeMonth(month: string) {
    setMonths((prev) => prev.filter((m) => m !== month));
  }

  const grandTotal = data.reduce((sum, m) => sum + m.totalPay, 0);

  return (
    <div>
      <Link href="/staff" className="mb-3 inline-block text-sm font-bold text-brand-700 hover:underline">
        ← กลับไปหน้าพนักงาน
      </Link>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">{employee?.name ?? "..."}</h1>
      {employee && (
        <p className="mb-4 text-sm text-gray-500">
          <span className="rounded-full bg-gray-100 px-2 py-0.5 font-bold text-gray-600">{typeLabel[employee.employeeType]}</span>{" "}
          อัตรา {employee.salary.toLocaleString()}
          {employee.employeeType === "PART_TIME" ? " บาท/วัน" : " บาท/เดือน"}
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="text-sm font-bold text-gray-700">เพิ่มเดือนเทียบ:</label>
        <input
          type="month"
          onChange={(e) => e.target.value && addMonth(e.target.value)}
          value=""
          className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none"
        />
        {months.map((m) => (
          <span key={m} className="flex items-center gap-1 rounded-full bg-brand-100 px-3 py-1 text-sm font-bold text-brand-700">
            {m}
            <button onClick={() => removeMonth(m)} className="text-brand-500 hover:text-brand-800">
              ×
            </button>
          </span>
        ))}
      </div>

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">เดือน</th>
                <th className="px-4 py-3">สาขาที่ทำ</th>
                <th className="px-3 py-3 text-center">ทำงาน</th>
                <th className="px-3 py-3 text-center">หยุด</th>
                <th className="px-3 py-3 text-center">OT</th>
                <th className="px-3 py-3 text-right">ค่าแรงพื้นฐาน</th>
                <th className="px-3 py-3 text-right">OT พิเศษ</th>
                <th className="px-3 py-3 text-right">ค่าวันหยุด</th>
                <th className="px-3 py-3 text-right">ค่ารถ</th>
                <th className="bg-brand-50 px-3 py-3 text-right text-brand-700">รวมจ่าย</th>
                <th className="px-3 py-3 text-center">วันหยุดขั้นต่ำ</th>
              </tr>
            </thead>
            <tbody>
              {data.map((m) => (
                <tr key={m.month} className="border-t border-gray-100">
                  <td className="px-4 py-2 font-bold text-gray-800">
                    {m.month}
                    {m.closed && (
                      <span className="ml-1 text-xs font-normal text-gray-400" title="ปิดรอบแล้ว — ตัวเลขคือยอดที่จ่ายจริง ไม่เปลี่ยนตามเงินเดือนปัจจุบัน">
                        🔒
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex flex-wrap gap-1">
                      {m.branches.length === 0 ? (
                        <span className="text-xs text-gray-300">-</span>
                      ) : (
                        m.branches.map((b) => (
                          <span key={b.name} className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800">
                            {b.name} ×{b.days}
                          </span>
                        ))
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-center font-extrabold text-gray-700">{m.workDays}</td>
                  <td className="px-3 py-2 text-center font-bold text-gray-500">{m.offDays}</td>
                  <td className="px-3 py-2 text-center">
                    {m.otDays > 0 ? <span className="rounded-full bg-purple-100 px-2 py-0.5 font-bold text-purple-700">{m.otDays}</span> : <span className="text-gray-300">0</span>}
                  </td>
                  <td className="px-3 py-2 text-right font-medium text-gray-700">{m.basePay.toLocaleString()} ฿</td>
                  <td className="px-3 py-2 text-right font-medium text-purple-700">{m.otPay > 0 ? `${m.otPay.toLocaleString()} ฿` : "-"}</td>
                  <td className="px-3 py-2 text-right font-medium text-emerald-700">{m.holidayPay > 0 ? `${m.holidayPay.toLocaleString()} ฿` : "-"}</td>
                  <td className="px-3 py-2 text-right font-medium text-gray-700">{m.transportTotal > 0 ? `${m.transportTotal.toLocaleString()} ฿` : "-"}</td>
                  <td className="bg-brand-50 px-3 py-2 text-right font-extrabold text-brand-700">{m.totalPay.toLocaleString()} ฿</td>
                  <td className={`px-3 py-2 text-center font-bold ${m.offDeficit > 0 ? "bg-red-500 text-white" : "text-green-600"}`}>
                    {m.offDeficit > 0 ? `ขาด ${m.offDeficit}` : "ครบ"}
                  </td>
                </tr>
              ))}
            </tbody>
            {data.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-gray-300 bg-gray-50">
                  <td colSpan={9} className="px-4 py-3 text-right font-bold text-gray-700">
                    รวมทุกเดือนที่แสดง
                  </td>
                  <td className="bg-brand-100 px-3 py-3 text-right text-lg font-extrabold text-brand-800">{grandTotal.toLocaleString()} ฿</td>
                  <td></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
}
