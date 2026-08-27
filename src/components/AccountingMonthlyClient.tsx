"use client";

import { useCallback, useEffect, useState } from "react";

type Category = "branch" | "factory" | "office" | "other";
type Source = "computed" | "manual";
// Purely a UI grouping for the "add employee" picker — Part-time is a branch
// employeeType, not its own storage category, but it deserves its own tab since
// the combined branch+PT list is long enough to make picking a name tedious.
type Group = "branch" | "parttime" | "factory" | "office";

interface Row {
  category: Category;
  employeeId: string;
  name: string;
  pndOneAmount: number;
  withholdingTaxAmount: number;
  socialSecurityBase: number;
  socialSecurityContribution: number;
  source: Source;
}

interface Draft {
  pndOneAmount: string;
  withholdingTaxAmount: string;
  socialSecurityBase: string;
  socialSecurityContribution: string;
}

interface PickerEmployee {
  category: Exclude<Category, "other">;
  group: Group;
  employeeId: string;
  name: string;
  isActive: boolean;
}

const CATEGORY_LABEL: Record<Category, string> = { branch: "สาขา", factory: "โรงงาน", office: "ออฟฟิส", other: "อื่นๆ (พนักงานเก่า)" };
const GROUP_LABEL: Record<Group, string> = { branch: "สาขา", parttime: "Part-time", factory: "โรงงาน", office: "ออฟฟิส" };

function currentYearMonth() {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

function fmt(n: number) {
  return n.toLocaleString();
}

export default function AccountingMonthlyClient() {
  const [{ year, month }, setYearMonth] = useState(currentYearMonth());
  const [rows, setRows] = useState<Row[]>([]);
  const [pickerEmployees, setPickerEmployees] = useState<PickerEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [adding, setAdding] = useState(false);
  const [pickMode, setPickMode] = useState<"existing" | "freeform">("existing");
  const [pickGroup, setPickGroup] = useState<Group | null>(null);
  const [pickValue, setPickValue] = useState("");
  const [freeformName, setFreeformName] = useState("");

  const rowKey = (category: string, employeeId: string) => `${category}:${employeeId}`;

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/reports/accounting-monthly?year=${year}&month=${month}`);
    const data = await res.json();
    if (res.ok) {
      setRows(data.rows);
      setPickerEmployees(data.pickerEmployees);
      const nextDrafts: Record<string, Draft> = {};
      for (const r of data.rows as Row[]) {
        nextDrafts[rowKey(r.category, r.employeeId)] = {
          pndOneAmount: r.pndOneAmount ? String(r.pndOneAmount) : "",
          withholdingTaxAmount: r.withholdingTaxAmount ? String(r.withholdingTaxAmount) : "",
          socialSecurityBase: r.socialSecurityBase ? String(r.socialSecurityBase) : "",
          socialSecurityContribution: r.socialSecurityContribution ? String(r.socialSecurityContribution) : "",
        };
      }
      setDrafts(nextDrafts);
    }
    setLoading(false);
  }, [year, month]);

  useEffect(() => {
    load();
  }, [load]);

  function onMonthInputChange(value: string) {
    const [y, m] = value.split("-").map(Number);
    if (y && m) setYearMonth({ year: y, month: m });
  }

  async function save(row: { category: Category; employeeId: string; name: string }) {
    const key = rowKey(row.category, row.employeeId);
    const draft = drafts[key];
    setSavingKey(key);
    setErrorKey(null);
    const res = await fetch("/api/reports/accounting-monthly", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employeeCategory: row.category,
        employeeId: row.employeeId,
        employeeName: row.name,
        year,
        month,
        pndOneAmount: Number(draft?.pndOneAmount) || 0,
        withholdingTaxAmount: Number(draft?.withholdingTaxAmount) || 0,
        socialSecurityBase: Number(draft?.socialSecurityBase) || 0,
        socialSecurityContribution: Number(draft?.socialSecurityContribution) || 0,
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

  async function removeRow(row: Row) {
    if (!confirm(`ลบ ${row.name} ออกจากเดือนนี้?`)) return;
    await fetch("/api/reports/accounting-monthly", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeCategory: row.category, employeeId: row.employeeId, year, month }),
    });
    await load();
  }

  function confirmAdd() {
    if (pickMode === "existing") {
      const picked = pickerEmployees.find((p) => rowKey(p.category, p.employeeId) === pickValue);
      if (!picked) return;
      const key = rowKey(picked.category, picked.employeeId);
      setRows((prev) => [
        ...prev,
        { category: picked.category, employeeId: picked.employeeId, name: picked.name, pndOneAmount: 0, withholdingTaxAmount: 0, socialSecurityBase: 0, socialSecurityContribution: 0, source: "manual" },
      ]);
      setDrafts((prev) => ({ ...prev, [key]: { pndOneAmount: "", withholdingTaxAmount: "", socialSecurityBase: "", socialSecurityContribution: "" } }));
      setPickerEmployees((prev) => prev.filter((p) => rowKey(p.category, p.employeeId) !== pickValue));
    } else {
      if (!freeformName.trim()) return;
      const employeeId = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const key = rowKey("other", employeeId);
      setRows((prev) => [
        ...prev,
        { category: "other", employeeId, name: freeformName.trim(), pndOneAmount: 0, withholdingTaxAmount: 0, socialSecurityBase: 0, socialSecurityContribution: 0, source: "manual" },
      ]);
      setDrafts((prev) => ({ ...prev, [key]: { pndOneAmount: "", withholdingTaxAmount: "", socialSecurityBase: "", socialSecurityContribution: "" } }));
    }
    setAdding(false);
    setPickGroup(null);
    setPickValue("");
    setFreeformName("");
  }

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">รายงานภงด.1 + ประกันสังคมรายเดือน</h1>
      <p className="mb-4 text-sm text-gray-500">
        ภงด.1: เงินได้ทั้งสิ้น = รายได้ทุกตัวรวมกัน (ไม่รวมเงินเบิก), ภาษีนำส่งทั้งสิ้น = ยอดหัก ณ ที่จ่ายจริง — ประกันสังคม: ค่าจ้างที่จ่ายจริง = ฐานเงินเดือนล้วนๆ
        (ไม่รวม OT/รายได้อื่นๆ/เงินเบิก), เงินสมทบผู้ประกันตน = ยอดหักประกันสังคมจริง เดือนที่ปิดรอบเงินเดือนแล้วจะคำนวณให้อัตโนมัติ (พื้นหลังเทา แก้ไขเองไม่ได้)
        เดือนอื่นกด &quot;เพิ่มพนักงาน&quot; เพื่อกรอกเอง — เลือกจากรายชื่อในระบบ หรือพิมพ์ชื่อเองถ้าเป็นพนักงานเก่าที่ไม่มีในระบบแล้ว
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">เดือน</label>
        <input
          type="month"
          value={`${year}-${String(month).padStart(2, "0")}`}
          onChange={(e) => onMonthInputChange(e.target.value)}
          className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800"
        />
        <button
          type="button"
          onClick={() => {
            setAdding((v) => !v);
            setPickGroup(null);
            setPickValue("");
            setPickMode("existing");
          }}
          className="ml-auto rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-700"
        >
          {adding ? "ยกเลิก" : "➕ เพิ่มพนักงาน"}
        </button>
      </div>

      {adding && (
        <div className="mb-4 rounded-2xl border-2 border-brand-200 bg-brand-50 p-4">
          <div className="mb-3 flex gap-2">
            <button
              type="button"
              onClick={() => setPickMode("existing")}
              className={`rounded-full px-3 py-1 text-xs font-bold ${pickMode === "existing" ? "bg-brand-600 text-white" : "bg-white text-gray-600 ring-1 ring-gray-200"}`}
            >
              เลือกจากพนักงานในระบบ
            </button>
            <button
              type="button"
              onClick={() => setPickMode("freeform")}
              className={`rounded-full px-3 py-1 text-xs font-bold ${pickMode === "freeform" ? "bg-brand-600 text-white" : "bg-white text-gray-600 ring-1 ring-gray-200"}`}
            >
              พิมพ์ชื่อเอง (พนักงานเก่าที่ไม่มีในระบบ)
            </button>
          </div>
          {pickMode === "existing" ? (
            <>
              <p className="mb-2 text-xs font-bold text-gray-500">1. เลือกหมวดก่อน</p>
              <div className="mb-3 flex flex-wrap gap-2">
                {(["branch", "parttime", "factory", "office"] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      setPickGroup(g);
                      setPickValue("");
                    }}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold ${pickGroup === g ? "bg-brand-600 text-white" : "bg-white text-gray-600 ring-1 ring-gray-200"}`}
                  >
                    {GROUP_LABEL[g]}
                  </button>
                ))}
              </div>
              {pickGroup && (
                <>
                  <p className="mb-2 text-xs font-bold text-gray-500">2. เลือกชื่อ</p>
                  <select value={pickValue} onChange={(e) => setPickValue(e.target.value)} className="w-full max-w-md rounded-lg border border-gray-300 px-3 py-2 text-sm">
                    <option value="">— เลือกพนักงาน ({GROUP_LABEL[pickGroup]}) —</option>
                    {pickerEmployees
                      .filter((p) => p.group === pickGroup)
                      .map((p) => (
                        <option key={rowKey(p.category, p.employeeId)} value={rowKey(p.category, p.employeeId)}>
                          {p.name}
                          {!p.isActive ? " (ลาออกแล้ว)" : ""}
                        </option>
                      ))}
                  </select>
                </>
              )}
            </>
          ) : (
            <input
              placeholder="ชื่อ-นามสกุล"
              value={freeformName}
              onChange={(e) => setFreeformName(e.target.value)}
              className="w-full max-w-md rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          )}
          <button type="button" onClick={confirmAdd} className="mt-3 rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white">
            เพิ่มเข้าตาราง
          </button>
        </div>
      )}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500">
          ยังไม่มีข้อมูลเดือนนี้ — กด &quot;➕ เพิ่มพนักงาน&quot; ด้านบนเพื่อเริ่มกรอก
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-2" rowSpan={2}>ชื่อ</th>
                <th className="px-3 py-2" rowSpan={2}>หมวด</th>
                <th className="border-l border-gray-200 px-3 py-1 text-center" colSpan={2}>ภงด.1</th>
                <th className="border-l border-gray-200 px-3 py-1 text-center" colSpan={2}>ประกันสังคม</th>
                <th className="px-3 py-2" rowSpan={2}></th>
              </tr>
              <tr>
                <th className="border-l border-gray-200 px-3 py-2 text-right">เงินได้ทั้งสิ้น</th>
                <th className="px-3 py-2 text-right">ภาษีนำส่งทั้งสิ้น</th>
                <th className="border-l border-gray-200 px-3 py-2 text-right">ค่าจ้างที่จ่ายจริง</th>
                <th className="px-3 py-2 text-right">เงินสมทบผู้ประกันตน</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const key = rowKey(row.category, row.employeeId);
                const draft = drafts[key] ?? { pndOneAmount: "", withholdingTaxAmount: "", socialSecurityBase: "", socialSecurityContribution: "" };
                return (
                  <tr key={key} className="border-t border-gray-100">
                    <td className="px-4 py-2 font-bold text-gray-800">{row.name}</td>
                    <td className="px-3 py-2 text-gray-500">{CATEGORY_LABEL[row.category]}</td>
                    {row.source === "computed" ? (
                      <>
                        <td className="border-l border-gray-100 bg-gray-50 px-3 py-2 text-right text-gray-500" title="คำนวณจากปิดรอบเงินเดือนจริง แก้ไขเองไม่ได้">
                          {fmt(row.pndOneAmount)}
                        </td>
                        <td className="bg-gray-50 px-3 py-2 text-right text-gray-500">{fmt(row.withholdingTaxAmount)}</td>
                        <td className="border-l border-gray-100 bg-gray-50 px-3 py-2 text-right text-gray-500">{fmt(row.socialSecurityBase)}</td>
                        <td className="bg-gray-50 px-3 py-2 text-right text-gray-500">{fmt(row.socialSecurityContribution)}</td>
                        <td className="bg-gray-50 px-3 py-2"></td>
                      </>
                    ) : (
                      <>
                        <td className="border-l border-gray-100 px-3 py-2">
                          <input
                            type="number"
                            min={0}
                            value={draft.pndOneAmount}
                            onChange={(e) => setDrafts((prev) => ({ ...prev, [key]: { ...prev[key], pndOneAmount: e.target.value } }))}
                            className="w-24 rounded border border-gray-300 px-2 py-1 text-right text-sm"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={0}
                            value={draft.withholdingTaxAmount}
                            onChange={(e) => setDrafts((prev) => ({ ...prev, [key]: { ...prev[key], withholdingTaxAmount: e.target.value } }))}
                            className="w-24 rounded border border-gray-300 px-2 py-1 text-right text-sm"
                          />
                        </td>
                        <td className="border-l border-gray-100 px-3 py-2">
                          <input
                            type="number"
                            min={0}
                            value={draft.socialSecurityBase}
                            onChange={(e) => setDrafts((prev) => ({ ...prev, [key]: { ...prev[key], socialSecurityBase: e.target.value } }))}
                            className="w-24 rounded border border-gray-300 px-2 py-1 text-right text-sm"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={0}
                            value={draft.socialSecurityContribution}
                            onChange={(e) => setDrafts((prev) => ({ ...prev, [key]: { ...prev[key], socialSecurityContribution: e.target.value } }))}
                            className="w-24 rounded border border-gray-300 px-2 py-1 text-right text-sm"
                          />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => save(row)}
                            disabled={savingKey === key}
                            className="rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-white disabled:opacity-50"
                          >
                            {savingKey === key ? "..." : "บันทึก"}
                          </button>
                          <button type="button" onClick={() => removeRow(row)} className="ml-1 rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-600">
                            ลบ
                          </button>
                          {errorKey === key && <p className="mt-1 text-xs font-bold text-red-600">{errorMsg}</p>}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
