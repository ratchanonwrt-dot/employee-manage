"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";

type Category = "branch" | "factory" | "office";
type Source = "computed" | "manual" | "none";

interface MonthCell {
  pndOneAmount: number;
  socialSecurityBase: number;
  source: Source;
}

interface EmployeeRow {
  category: Category;
  employeeId: string;
  name: string;
  isActive: boolean;
  months: Record<number, MonthCell>;
}

const CATEGORY_LABEL: Record<Category, string> = { branch: "สาขา", factory: "โรงงาน", office: "ออฟฟิส" };
const MONTH_LABEL = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

function currentYear() {
  return new Date().getFullYear();
}

function fmt(n: number) {
  return n === 0 ? "-" : n.toLocaleString();
}

function cellKey(row: EmployeeRow, month: number) {
  return `${row.category}:${row.employeeId}:${month}`;
}

export default function AccountingMonthlyClient() {
  const [year, setYear] = useState(currentYear());
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, { pndOneAmount: string; socialSecurityBase: string }>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/reports/accounting-monthly?year=${year}`);
    const data = await res.json();
    if (res.ok) {
      setEmployees(data.employees);
      const nextDrafts: Record<string, { pndOneAmount: string; socialSecurityBase: string }> = {};
      for (const row of data.employees as EmployeeRow[]) {
        for (let month = 1; month <= 12; month++) {
          const c = row.months[month];
          nextDrafts[cellKey(row, month)] = {
            pndOneAmount: c.pndOneAmount ? String(c.pndOneAmount) : "",
            socialSecurityBase: c.socialSecurityBase ? String(c.socialSecurityBase) : "",
          };
        }
      }
      setDrafts(nextDrafts);
    }
    setLoading(false);
  }, [year]);

  useEffect(() => {
    load();
  }, [load]);

  async function save(row: EmployeeRow, month: number) {
    const key = cellKey(row, month);
    const draft = drafts[key];
    setSavingKey(key);
    setErrorKey(null);
    const res = await fetch("/api/reports/accounting-monthly", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employeeCategory: row.category,
        employeeId: row.employeeId,
        year,
        month,
        pndOneAmount: Number(draft.pndOneAmount) || 0,
        socialSecurityBase: Number(draft.socialSecurityBase) || 0,
      }),
    });
    setSavingKey(null);
    if (!res.ok) {
      const data = await res.json();
      setErrorKey(key);
      setErrorMsg(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    await load();
  }

  const totals = (row: EmployeeRow) => {
    let pndOne = 0;
    let ss = 0;
    for (let month = 1; month <= 12; month++) {
      pndOne += row.months[month]?.pndOneAmount ?? 0;
      ss += row.months[month]?.socialSecurityBase ?? 0;
    }
    return { pndOne, ss };
  };

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">รายงานภงด.1 + ประกันสังคมรายเดือน</h1>
      <p className="mb-4 text-sm text-gray-500">
        ภงด.1 = รายได้ทุกตัวรวมกัน (ไม่รวมเงินเบิก) — ประกันสังคม = ฐานเงินเดือนล้วนๆ (ไม่รวม OT/รายได้อื่นๆ/เงินเบิก) เดือนที่ปิดรอบเงินเดือนแล้วจะคำนวณให้อัตโนมัติ
        (พื้นหลังเทา แก้ไขเองไม่ได้) เดือนที่ยังไม่มีข้อมูล — เช่นเดือนย้อนหลังก่อนใช้ระบบนี้ — กรอกเองได้เลย ตัวเลขจะรวมเป็นยอดทั้งปีให้อัตโนมัติ
      </p>

      <div className="mb-4 flex items-center gap-3">
        <label className="text-sm font-bold text-gray-700">ปี (พ.ศ. หรือ ค.ศ.)</label>
        <input
          type="number"
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="w-28 rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800"
        />
      </div>

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 text-left font-bold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="sticky left-0 z-10 bg-gray-50 px-3 py-3">หมวด</th>
                <th className="sticky left-14 z-10 bg-gray-50 px-3 py-3">ชื่อ</th>
                {MONTH_LABEL.map((m) => (
                  <th key={m} className="px-2 py-3 text-center">
                    {m}
                  </th>
                ))}
                <th className="px-3 py-3 text-center">รวมทั้งปี</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((row) => {
                const t = totals(row);
                return (
                  <tr key={`${row.category}:${row.employeeId}`} className={clsx("border-t border-gray-100", !row.isActive && "opacity-50")}>
                    <td className="sticky left-0 z-10 bg-white px-3 py-2">
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-600">{CATEGORY_LABEL[row.category]}</span>
                    </td>
                    <td className="sticky left-14 z-10 bg-white px-3 py-2 font-bold text-gray-800">{row.name}</td>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((month) => {
                      const cell = row.months[month];
                      const key = cellKey(row, month);
                      const draft = drafts[key] ?? { pndOneAmount: "", socialSecurityBase: "" };
                      if (cell.source === "computed") {
                        return (
                          <td key={month} className="whitespace-nowrap bg-gray-50 px-2 py-2 text-center text-gray-500" title="คำนวณจากปิดรอบเงินเดือนจริง แก้ไขเองไม่ได้">
                            <p>ภงด.1 {fmt(cell.pndOneAmount)}</p>
                            <p>ปกส. {fmt(cell.socialSecurityBase)}</p>
                          </td>
                        );
                      }
                      return (
                        <td key={month} className="px-1 py-1 align-top">
                          <div className="flex flex-col gap-0.5">
                            <input
                              type="number"
                              min={0}
                              placeholder="ภงด.1"
                              value={draft.pndOneAmount}
                              onChange={(e) => setDrafts((prev) => ({ ...prev, [key]: { ...prev[key], pndOneAmount: e.target.value } }))}
                              onBlur={() => save(row, month)}
                              className="w-20 rounded border border-gray-300 px-1 py-0.5 text-xs"
                            />
                            <input
                              type="number"
                              min={0}
                              placeholder="ปกส."
                              value={draft.socialSecurityBase}
                              onChange={(e) => setDrafts((prev) => ({ ...prev, [key]: { ...prev[key], socialSecurityBase: e.target.value } }))}
                              onBlur={() => save(row, month)}
                              className="w-20 rounded border border-gray-300 px-1 py-0.5 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => save(row, month)}
                              disabled={savingKey === key}
                              className="rounded bg-brand-600 px-1.5 py-0.5 text-[10px] font-bold text-white disabled:opacity-50"
                            >
                              {savingKey === key ? "..." : "บันทึก"}
                            </button>
                            {errorKey === key && <span className="text-[10px] font-bold text-red-600">{errorMsg}</span>}
                          </div>
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap bg-brand-50 px-3 py-2 text-center font-bold text-brand-700">
                      <p>ภงด.1 {fmt(t.pndOne)}</p>
                      <p>ปกส. {fmt(t.ss)}</p>
                    </td>
                  </tr>
                );
              })}
              {employees.length === 0 && (
                <tr>
                  <td colSpan={15} className="px-4 py-6 text-center text-gray-400">
                    ไม่มีข้อมูลพนักงาน
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
