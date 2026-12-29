"use client";

import { useState } from "react";
import { formatDate } from "@/lib/dateFormat";

interface OtEntry {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  type: string;
  amount: number;
  note: string | null;
  recordedByName: string;
}

const money = (amount: number) => amount.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function FactoryOtBreakdown({ entries, start, end }: { entries: OtEntry[]; start: string; end: string }) {
  const [employeeId, setEmployeeId] = useState("");
  const otEntries = entries.filter((entry) => entry.type === "OT" && entry.date >= start && entry.date <= end);
  // ใช้รหัสพนักงานแทนชื่อ เพื่อไม่รวมยอดของคนชื่อซ้ำ และยังดูรายการของคนที่ลาออกได้.
  const byEmployee = new Map<string, { id: string; name: string; count: number; total: number }>();
  for (const entry of otEntries) {
    const summary = byEmployee.get(entry.employeeId) ?? { id: entry.employeeId, name: entry.employeeName, count: 0, total: 0 };
    summary.count++;
    summary.total += entry.amount;
    byEmployee.set(entry.employeeId, summary);
  }
  const summaries = [...byEmployee.values()].sort((a, b) => a.name.localeCompare(b.name, "th"));
  const visibleSummaries = employeeId ? summaries.filter((summary) => summary.id === employeeId) : summaries;
  const visibleEntries = employeeId ? otEntries.filter((entry) => entry.employeeId === employeeId) : otEntries;
  const total = visibleEntries.reduce((sum, entry) => sum + entry.amount, 0);

  function exportCsv() {
    // หมายเหตุและชื่อเป็นข้อความที่ผู้ใช้กรอกเอง จึงต้องกัน Excel ตีความเป็นสูตร.
    const cell = (value: string | number) => {
      const text = String(value);
      const safe = /^[\s]*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows: (string | number)[][] = [
      ["รหัสรายการ", "วันที่", "ชื่อพนักงาน", "ยอดโอที (บาท)", "หมายเหตุ / ที่มา", "ผู้บันทึก"],
      ...visibleEntries.map((entry) => [entry.id, entry.date, entry.employeeName, entry.amount, entry.note ?? "", entry.recordedByName]),
      ["", "", "รวมตามรายการ", total.toFixed(2), "", ""],
    ];
    const blob = new Blob(["\uFEFF", rows.map((row) => row.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `factory-ot-${start}-${end}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section aria-labelledby="factory-ot-heading" className="mb-6 rounded-2xl border border-purple-200 bg-white p-4 shadow-sm">
      <h2 id="factory-ot-heading" className="text-lg font-extrabold text-gray-800">ที่มาของยอดโอที (โรงงาน)</h2>
      <p className="mt-1 text-sm text-gray-500">{formatDate(start)} – {formatDate(end)} · รวมเฉพาะรายการประเภท OT ที่บันทึกเป็นเงิน</p>
      <p className="mt-1 text-xs text-gray-500">หากเทียบกับเงินเดือน ให้เลือกวันที่ให้ตรงงวด ชั่วโมงโอทีในหน้าเวลาทำงานไม่ได้แปลงเป็นยอดเงินในตารางนี้</p>
      <div className="my-4 flex flex-wrap items-center gap-3">
        <label htmlFor="factory-ot-employee" className="text-sm font-bold text-gray-700">ดูรายบุคคล</label>
        <select id="factory-ot-employee" value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} className="max-w-full rounded-lg border-2 border-purple-200 px-3 py-2 text-sm font-bold text-gray-800">
          <option value="">พนักงานทั้งหมดที่มีโอที</option>
          {employeeId && !byEmployee.has(employeeId) && <option value={employeeId}>พนักงานที่เลือกไม่มีโอทีในช่วงนี้</option>}
          {summaries.map((summary) => <option key={summary.id} value={summary.id}>{summary.name}</option>)}
        </select>
        <button type="button" onClick={() => setEmployeeId("")} disabled={!employeeId} className="rounded-full bg-gray-100 px-3 py-2 text-sm font-bold text-gray-700 disabled:opacity-50">แสดงทั้งหมด</button>
        <button type="button" onClick={exportCsv} disabled={visibleEntries.length === 0} className="rounded-full bg-purple-700 px-4 py-2 text-sm font-bold text-white hover:bg-purple-800 disabled:opacity-50">ดาวน์โหลดรายการ CSV</button>
      </div>
      <p className="mb-3 text-sm font-bold text-purple-800" aria-live="polite">{visibleSummaries.length} คน · {visibleEntries.length} รายการ · รวมตามรายการ {money(total)} บาท</p>
      {visibleEntries.length === 0 ? (
        <p className="rounded-lg bg-gray-50 p-4 text-sm text-gray-500">ไม่พบรายการโอทีตามเงื่อนไขที่เลือก</p>
      ) : (
        <>
          <div className="mb-4 overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="mb-2 text-left font-bold text-gray-700">สรุปโอทีรายคน — กดชื่อเพื่อดูที่มา</caption>
              <thead className="bg-purple-50 text-left text-gray-600"><tr><th className="px-3 py-2">พนักงาน</th><th className="px-3 py-2 text-right">จำนวนรายการ</th><th className="px-3 py-2 text-right">รวมโอที (บาท)</th></tr></thead>
              <tbody>{visibleSummaries.map((summary) => (
                <tr key={summary.id} className="border-t border-gray-100"><td className="px-3 py-2"><button type="button" onClick={() => setEmployeeId(summary.id)} className="font-bold text-purple-700 underline hover:text-purple-900">{summary.name}</button></td><td className="px-3 py-2 text-right">{summary.count}</td><td className="px-3 py-2 text-right font-bold tabular-nums">{money(summary.total)}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="mb-2 text-left font-bold text-gray-700">รายการที่นำมารวมเป็นยอดโอที</caption>
              <thead className="bg-gray-50 text-left text-gray-600"><tr><th className="px-3 py-2">วันที่</th><th className="px-3 py-2">พนักงาน</th><th className="px-3 py-2 text-right">ยอดโอที (บาท)</th><th className="px-3 py-2">หมายเหตุ / ที่มา</th><th className="px-3 py-2">ผู้บันทึก</th><th className="px-3 py-2">ใบรายการ</th></tr></thead>
              <tbody>{visibleEntries.map((entry) => (
                <tr key={entry.id} className="border-t border-gray-100"><td className="whitespace-nowrap px-3 py-2">{formatDate(entry.date)}</td><td className="px-3 py-2 font-bold">{entry.employeeName}</td><td className="px-3 py-2 text-right font-bold tabular-nums text-purple-700">{money(entry.amount)}</td><td className="min-w-40 whitespace-pre-wrap break-words px-3 py-2 text-gray-600">{entry.note?.trim() || "ไม่ได้ระบุหมายเหตุ"}</td><td className="px-3 py-2 text-gray-600">{entry.recordedByName}</td><td className="px-3 py-2"><a href={`/print/ot-leave?kind=factory&id=${encodeURIComponent(entry.id)}`} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap font-bold text-purple-700 underline">ดูใบรายการ</a></td></tr>
              ))}</tbody>
              <tfoot className="border-t-2 border-gray-200 bg-purple-50 font-bold"><tr><td colSpan={2} className="px-3 py-2">รวมตามรายการ</td><td className="px-3 py-2 text-right tabular-nums">{money(total)}</td><td colSpan={3} /></tr></tfoot>
            </table>
          </div>
        </>
      )}
      <p className="mt-3 text-xs text-gray-500">ยอดนี้รวมรายการบันทึกปัจจุบันก่อนปัดเศษเป็นเงินบาทในเงินเดือน หากมีการแก้ไขรายการหลังปิดรอบ ยอดอาจต่างจากยอดเงินเดือนงวดที่ปิดแล้ว</p>
    </section>
  );
}
