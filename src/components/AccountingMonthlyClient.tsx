"use client";

import { useCallback, useEffect, useState } from "react";

type Category = "branch" | "factory" | "office" | "other";
type Source = "computed" | "manual" | "override";
// Purely a UI grouping for the "add employee" picker — Part-time is a branch
// employeeType, not its own storage category, but it deserves its own tab since
// the combined branch+PT list is long enough to make picking a name tedious.
type Group = "branch" | "parttime" | "factory" | "office";
type PayrollCategory = Exclude<Category, "other">;

interface Row {
  category: Category;
  employeeId: string;
  name: string;
  pndOneAmount: number;
  withholdingTaxAmount: number;
  socialSecurityBase: number;
  socialSecurityContribution: number;
  source: Source;
  taxOverride: number | null;
  taxOverrideNote: string | null;
}

interface Draft {
  pndOneAmount: string;
  withholdingTaxAmount: string;
  socialSecurityBase: string;
  socialSecurityContribution: string;
}

interface PickerEmployee {
  category: PayrollCategory;
  group: Group;
  employeeId: string;
  name: string;
  isActive: boolean;
}

const CATEGORY_LABEL: Record<Category, string> = { branch: "สาขา", factory: "โรงงาน", office: "ออฟฟิส", other: "อื่นๆ (พนักงานเก่า)" };
const GROUP_LABEL: Record<Group, string> = { branch: "สาขา", parttime: "Part-time", factory: "โรงงาน", office: "ออฟฟิส" };
const EMPTY_DRAFT: Draft = { pndOneAmount: "", withholdingTaxAmount: "", socialSecurityBase: "", socialSecurityContribution: "" };

function currentYearMonth() {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

function fmt(n: number) {
  return n.toLocaleString();
}

const rowKey = (category: string, employeeId: string) => `${category}:${employeeId}`;

export default function AccountingMonthlyClient() {
  const [{ year, month }, setYearMonth] = useState(currentYearMonth());
  const [rows, setRows] = useState<Row[]>([]);
  const [pickerEmployees, setPickerEmployees] = useState<PickerEmployee[]>([]);
  const [finalClosed, setFinalClosed] = useState<Record<PayrollCategory, boolean>>({ branch: false, factory: false, office: false });
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // แถวกรอกเองที่ผู้ใช้กด "+ ประกันสังคม" — ให้โผล่ในตาราง สปส. เพื่อกรอกได้ ทั้งที่ยังไม่มียอด
  const [ssEditKeys, setSsEditKeys] = useState<Set<string>>(new Set());
  // แถวที่กำลังเปิดช่องปรับภาษี -> ค่าที่พิมพ์
  const [taxEdit, setTaxEdit] = useState<Record<string, { amount: string; note: string }>>({});

  const [adding, setAdding] = useState(false);
  const [pickMode, setPickMode] = useState<"existing" | "freeform" | "tax">("existing");
  const [pickGroup, setPickGroup] = useState<Group | null>(null);
  const [pickValue, setPickValue] = useState("");
  const [freeformName, setFreeformName] = useState("");
  const [pickTax, setPickTax] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/reports/accounting-monthly?year=${year}&month=${month}`);
    const data = await res.json();
    if (res.ok) {
      setRows(data.rows);
      setPickerEmployees(data.pickerEmployees);
      setFinalClosed(data.finalClosed);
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
      setTaxEdit({});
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

  function setDraftField(key: string, field: keyof Draft, value: string) {
    setDrafts((prev) => ({ ...prev, [key]: { ...(prev[key] ?? EMPTY_DRAFT), [field]: value } }));
  }

  async function saveManual(row: { category: Category; employeeId: string; name: string }) {
    const key = rowKey(row.category, row.employeeId);
    const draft = drafts[key] ?? EMPTY_DRAFT;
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
        pndOneAmount: Number(draft.pndOneAmount) || 0,
        withholdingTaxAmount: Number(draft.withholdingTaxAmount) || 0,
        socialSecurityBase: Number(draft.socialSecurityBase) || 0,
        socialSecurityContribution: Number(draft.socialSecurityContribution) || 0,
      }),
    });
    setSavingKey(null);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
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

  async function saveTaxOverride(category: PayrollCategory, employeeId: string, amount: string, note: string) {
    const key = rowKey(category, employeeId);
    const value = Number(amount);
    if (amount.trim() === "" || Number.isNaN(value) || value < 0) {
      setErrorKey(key);
      setErrorMsg("กรอกยอดภาษีให้ถูกต้อง (0 ขึ้นไป)");
      return false;
    }
    setSavingKey(key);
    setErrorKey(null);
    const res = await fetch("/api/reports/accounting-monthly/tax-override", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeCategory: category, employeeId, year, month, withholdingTax: value, note: note || undefined }),
    });
    setSavingKey(null);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setErrorKey(key);
      setErrorMsg(data.error ?? "บันทึกไม่สำเร็จ");
      return false;
    }
    await load();
    return true;
  }

  async function clearTaxOverride(row: Row) {
    if (!confirm(`กลับไปใช้ภาษีตามที่ระบบคำนวณของ ${row.name}?`)) return;
    const key = rowKey(row.category, row.employeeId);
    setSavingKey(key);
    const res = await fetch("/api/reports/accounting-monthly/tax-override", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeCategory: row.category, employeeId: row.employeeId, year, month }),
    });
    setSavingKey(null);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setErrorKey(key);
      setErrorMsg(data.error ?? "ลบไม่สำเร็จ");
      return;
    }
    await load();
  }

  async function confirmAdd() {
    if (pickMode === "freeform") {
      if (!freeformName.trim()) return;
      const employeeId = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const key = rowKey("other", employeeId);
      setRows((prev) => [
        ...prev,
        { category: "other", employeeId, name: freeformName.trim(), pndOneAmount: 0, withholdingTaxAmount: 0, socialSecurityBase: 0, socialSecurityContribution: 0, source: "manual", taxOverride: null, taxOverrideNote: null },
      ]);
      setDrafts((prev) => ({ ...prev, [key]: EMPTY_DRAFT }));
    } else {
      const picked = pickerEmployees.find((p) => rowKey(p.category, p.employeeId) === pickValue);
      if (!picked) return;
      if (pickMode === "tax") {
        const ok = await saveTaxOverride(picked.category, picked.employeeId, pickTax, "");
        if (!ok) return;
      } else {
        const key = rowKey(picked.category, picked.employeeId);
        setRows((prev) => [
          ...prev,
          { category: picked.category, employeeId: picked.employeeId, name: picked.name, pndOneAmount: 0, withholdingTaxAmount: 0, socialSecurityBase: 0, socialSecurityContribution: 0, source: "manual", taxOverride: null, taxOverrideNote: null },
        ]);
        setDrafts((prev) => ({ ...prev, [key]: EMPTY_DRAFT }));
        setPickerEmployees((prev) => prev.filter((p) => rowKey(p.category, p.employeeId) !== pickValue));
      }
    }
    setAdding(false);
    setPickGroup(null);
    setPickValue("");
    setFreeformName("");
    setPickTax("");
  }

  // ภงด.1 = ทุกคนที่มีเงินได้เดือนนี้ ไม่ว่าจะมีประกันสังคมหรือไม่
  const pndRows = rows;
  // สปส. = เฉพาะผู้ประกันตนที่มีเงินสมทบจริง (+ แถวกรอกเองที่ผู้ใช้กดเปิดไว้เพื่อกรอก)
  const ssRows = rows.filter((r) => r.socialSecurityContribution > 0 || (r.source === "manual" && ssEditKeys.has(rowKey(r.category, r.employeeId))));
  const notInSs = rows.filter((r) => r.source !== "override" && r.socialSecurityContribution <= 0).length;

  const pndTotal = pndRows.reduce(
    (acc, r) => ({ income: acc.income + r.pndOneAmount, tax: acc.tax + (r.source === "override" ? r.taxOverride ?? 0 : r.withholdingTaxAmount) }),
    { income: 0, tax: 0 }
  );
  const ssTotal = ssRows.reduce((acc, r) => ({ base: acc.base + r.socialSecurityBase, contribution: acc.contribution + r.socialSecurityContribution }), { base: 0, contribution: 0 });

  const taxPickerGroups = (["branch", "factory", "office"] as const).filter((g) => !finalClosed[g]);

  function renderTaxCell(row: Row) {
    const key = rowKey(row.category, row.employeeId);
    const editing = taxEdit[key];
    const locked = row.category !== "other" && finalClosed[row.category as PayrollCategory];

    if (editing) {
      return (
        <div className="flex flex-col items-end gap-1">
          <input
            type="number"
            min={0}
            autoFocus
            value={editing.amount}
            onChange={(e) => setTaxEdit((prev) => ({ ...prev, [key]: { ...prev[key], amount: e.target.value } }))}
            className="w-28 rounded border border-brand-300 px-2 py-1 text-right text-sm"
            placeholder="ภาษีทั้งเดือน"
          />
          <input
            value={editing.note}
            onChange={(e) => setTaxEdit((prev) => ({ ...prev, [key]: { ...prev[key], note: e.target.value } }))}
            className="w-28 rounded border border-gray-300 px-2 py-1 text-xs"
            placeholder="หมายเหตุ (ถ้ามี)"
          />
          <div className="flex gap-1">
            <button
              type="button"
              disabled={savingKey === key}
              onClick={() => saveTaxOverride(row.category as PayrollCategory, row.employeeId, editing.amount, editing.note)}
              className="rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-white disabled:opacity-50"
            >
              {savingKey === key ? "..." : "บันทึก"}
            </button>
            <button
              type="button"
              onClick={() =>
                setTaxEdit((prev) => {
                  const next = { ...prev };
                  delete next[key];
                  return next;
                })
              }
              className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600"
            >
              ยกเลิก
            </button>
          </div>
        </div>
      );
    }

    const shown = row.source === "override" ? row.taxOverride ?? 0 : row.withholdingTaxAmount;
    const pending = row.taxOverride != null && !locked && row.source !== "override" && row.taxOverride !== row.withholdingTaxAmount;
    return (
      <div className="flex flex-col items-end gap-0.5">
        <span className={row.taxOverride != null ? "font-bold text-brand-700" : "text-gray-600"}>{fmt(shown)}</span>
        {row.taxOverride != null && (
          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700" title={row.taxOverrideNote ?? undefined}>
            ตั้งเอง {fmt(row.taxOverride)}
            {row.source === "override" || pending ? " · หักตอนปิดรอบ" : ""}
          </span>
        )}
        {locked ? (
          <span className="text-[11px] text-gray-400" title="รอบสุดท้ายของเดือนปิดแล้ว — ยกเลิกการปิดรอบก่อนถึงจะปรับได้">🔒 ปิดรอบแล้ว</span>
        ) : (
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() =>
                setTaxEdit((prev) => ({ ...prev, [key]: { amount: String(row.taxOverride ?? row.withholdingTaxAmount ?? 0), note: row.taxOverrideNote ?? "" } }))
              }
              className="text-[11px] font-bold text-brand-600 underline"
            >
              ปรับภาษี
            </button>
            {row.taxOverride != null && (
              <button type="button" onClick={() => clearTaxOverride(row)} className="text-[11px] font-bold text-gray-500 underline">
                ใช้ตามระบบ
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">รายงานภงด.1 + ประกันสังคมรายเดือน</h1>
      <p className="mb-4 text-sm text-gray-500">
        ตัวเลขมาจากรอบเงินเดือนที่ปิดแล้ว (เงินได้ = รายได้ทุกตัวรวมกัน ไม่รวมเงินเบิก). <b>ปรับภาษี</b>ของพนักงานรายคนได้ — ระบบจะ
        <b>หักจากเงินเดือนจริงตามยอดนี้</b> (สาขา/โรงงานหักทั้งก้อนในงวด 2, ออฟฟิสหักในรอบเดือน) สลิป ยอดโอน และภงด.1 จึงตรงกันเสมอ
        — ปรับได้เฉพาะก่อนปิดรอบสุดท้ายของเดือน. เดือนที่ไม่มีข้อมูลในระบบกด &quot;เพิ่มพนักงาน&quot; เพื่อกรอกเอง
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">เดือน</label>
        <input
          type="month"
          value={`${year}-${String(month).padStart(2, "0")}`}
          onChange={(e) => onMonthInputChange(e.target.value)}
          className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800"
        />
        <span className="text-xs text-gray-500">
          ปิดรอบสุดท้ายแล้ว:{" "}
          {(["branch", "factory", "office"] as const).map((c) => (
            <span key={c} className={`ml-1 rounded-full px-2 py-0.5 font-bold ${finalClosed[c] ? "bg-gray-200 text-gray-600" : "bg-green-100 text-green-700"}`}>
              {CATEGORY_LABEL[c]} {finalClosed[c] ? "🔒" : "เปิดอยู่"}
            </span>
          ))}
        </span>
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
          {adding ? "ยกเลิก" : "➕ เพิ่มพนักงาน / ตั้งภาษี"}
        </button>
      </div>

      {adding && (
        <div className="mb-4 rounded-2xl border-2 border-brand-200 bg-brand-50 p-4">
          <div className="mb-3 flex flex-wrap gap-2">
            {(
              [
                ["existing", "กรอกเอง (เดือนที่ไม่มีข้อมูลในระบบ)"],
                ["tax", "ตั้งภาษีหัก ณ ที่จ่ายเอง (หักจากเงินเดือนจริง)"],
                ["freeform", "พิมพ์ชื่อเอง (พนักงานเก่าที่ไม่มีในระบบ)"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setPickMode(mode);
                  setPickGroup(null);
                  setPickValue("");
                }}
                className={`rounded-full px-3 py-1 text-xs font-bold ${pickMode === mode ? "bg-brand-600 text-white" : "bg-white text-gray-600 ring-1 ring-gray-200"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {pickMode === "freeform" ? (
            <input
              placeholder="ชื่อ-นามสกุล"
              value={freeformName}
              onChange={(e) => setFreeformName(e.target.value)}
              className="w-full max-w-md rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          ) : (
            <>
              <p className="mb-2 text-xs font-bold text-gray-500">1. เลือกหมวดก่อน</p>
              <div className="mb-3 flex flex-wrap gap-2">
                {(pickMode === "tax" ? taxPickerGroups : (["branch", "parttime", "factory", "office"] as const)).map((g) => (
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
                {pickMode === "tax" && taxPickerGroups.length === 0 && (
                  <span className="text-xs font-bold text-gray-500">ทุกหมวดปิดรอบสุดท้ายของเดือนนี้แล้ว — ยกเลิกการปิดรอบก่อนถึงจะตั้งภาษีได้</span>
                )}
              </div>
              {pickGroup && (
                <>
                  <p className="mb-2 text-xs font-bold text-gray-500">2. เลือกชื่อ</p>
                  <select value={pickValue} onChange={(e) => setPickValue(e.target.value)} className="w-full max-w-md rounded-lg border border-gray-300 px-3 py-2 text-sm">
                    <option value="">— เลือกพนักงาน ({GROUP_LABEL[pickGroup]}) —</option>
                    {pickerEmployees
                      .filter((p) => p.group === pickGroup && (pickMode !== "tax" || p.isActive))
                      .map((p) => (
                        <option key={rowKey(p.category, p.employeeId)} value={rowKey(p.category, p.employeeId)}>
                          {p.name}
                          {!p.isActive ? " (ลาออกแล้ว)" : ""}
                        </option>
                      ))}
                  </select>
                  {pickMode === "tax" && (
                    <div className="mt-3">
                      <p className="mb-2 text-xs font-bold text-gray-500">3. ภาษีหัก ณ ที่จ่ายทั้งเดือน (บาท)</p>
                      <input
                        type="number"
                        min={0}
                        value={pickTax}
                        onChange={(e) => setPickTax(e.target.value)}
                        className="w-40 rounded-lg border border-gray-300 px-3 py-2 text-right text-sm"
                      />
                    </div>
                  )}
                </>
              )}
            </>
          )}
          <button type="button" onClick={confirmAdd} className="mt-3 rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white">
            {pickMode === "tax" ? "บันทึกภาษี" : "เพิ่มเข้าตาราง"}
          </button>
          {errorKey && pickValue === errorKey && <p className="mt-2 text-xs font-bold text-red-600">{errorMsg}</p>}
        </div>
      )}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500">
          ยังไม่มีข้อมูลเดือนนี้ — กด &quot;➕ เพิ่มพนักงาน / ตั้งภาษี&quot; ด้านบนเพื่อเริ่มกรอก
        </p>
      ) : (
        <>
          <h2 className="mb-2 text-lg font-extrabold text-gray-800">ภงด.1 ({pndRows.length} คน)</h2>
          <div className="mb-8 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-2">ชื่อ</th>
                  <th className="px-3 py-2">หมวด</th>
                  <th className="px-3 py-2 text-right">เงินได้ทั้งสิ้น</th>
                  <th className="px-3 py-2 text-right">ภาษีนำส่งทั้งสิ้น</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {pndRows.map((row) => {
                  const key = rowKey(row.category, row.employeeId);
                  const draft = drafts[key] ?? EMPTY_DRAFT;
                  const isManual = row.source === "manual";
                  return (
                    <tr key={key} className="border-t border-gray-100 align-top">
                      <td className="px-4 py-2 font-bold text-gray-800">
                        {row.name}
                        {row.socialSecurityContribution <= 0 && row.source !== "override" && (
                          <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-500">ไม่มีประกันสังคม</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-gray-500">{CATEGORY_LABEL[row.category]}</td>
                      {isManual ? (
                        <>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="number"
                              min={0}
                              value={draft.pndOneAmount}
                              onChange={(e) => setDraftField(key, "pndOneAmount", e.target.value)}
                              className="w-28 rounded border border-gray-300 px-2 py-1 text-right text-sm"
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="number"
                              min={0}
                              value={draft.withholdingTaxAmount}
                              onChange={(e) => setDraftField(key, "withholdingTaxAmount", e.target.value)}
                              className="w-28 rounded border border-gray-300 px-2 py-1 text-right text-sm"
                            />
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => saveManual(row)}
                              disabled={savingKey === key}
                              className="rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-white disabled:opacity-50"
                            >
                              {savingKey === key ? "..." : "บันทึก"}
                            </button>
                            {row.socialSecurityContribution <= 0 && !ssEditKeys.has(key) && (
                              <button
                                type="button"
                                onClick={() => setSsEditKeys((prev) => new Set(prev).add(key))}
                                className="ml-1 rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-700"
                              >
                                + ประกันสังคม
                              </button>
                            )}
                            <button type="button" onClick={() => removeRow(row)} className="ml-1 rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-600">
                              ลบ
                            </button>
                            {errorKey === key && <p className="mt-1 text-xs font-bold text-red-600">{errorMsg}</p>}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-3 py-2 text-right text-gray-600" title="จากรอบเงินเดือนที่ปิดแล้ว">
                            {row.source === "override" ? <span className="text-xs text-gray-400">ยังไม่ปิดรอบ</span> : fmt(row.pndOneAmount)}
                          </td>
                          <td className="px-3 py-2 text-right">{renderTaxCell(row)}</td>
                          <td className="px-3 py-2">{errorKey === key && <p className="text-xs font-bold text-red-600">{errorMsg}</p>}</td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t-2 border-gray-200 bg-gray-50 font-extrabold text-gray-800">
                <tr>
                  <td className="px-4 py-2" colSpan={2}>
                    รวม
                  </td>
                  <td className="px-3 py-2 text-right">{fmt(pndTotal.income)}</td>
                  <td className="px-3 py-2 text-right">{fmt(pndTotal.tax)}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>

          <h2 className="mb-1 text-lg font-extrabold text-gray-800">ประกันสังคม ({ssRows.length} คน)</h2>
          <p className="mb-2 text-xs text-gray-500">
            แสดงเฉพาะผู้ประกันตนที่มีเงินสมทบเดือนนี้ — อีก {notInSs} คนที่ไม่ได้หักประกันสังคมอยู่ในภงด.1 ด้านบนตามปกติ
          </p>
          <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-2">ชื่อ</th>
                  <th className="px-3 py-2">หมวด</th>
                  <th className="px-3 py-2 text-right">ค่าจ้างที่จ่ายจริง</th>
                  <th className="px-3 py-2 text-right">เงินสมทบผู้ประกันตน</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {ssRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-4 text-center text-sm text-gray-400">
                      ไม่มีผู้ประกันตนที่มีเงินสมทบเดือนนี้
                    </td>
                  </tr>
                ) : (
                  ssRows.map((row) => {
                    const key = rowKey(row.category, row.employeeId);
                    const draft = drafts[key] ?? EMPTY_DRAFT;
                    return (
                      <tr key={key} className="border-t border-gray-100">
                        <td className="px-4 py-2 font-bold text-gray-800">{row.name}</td>
                        <td className="px-3 py-2 text-gray-500">{CATEGORY_LABEL[row.category]}</td>
                        {row.source === "manual" ? (
                          <>
                            <td className="px-3 py-2 text-right">
                              <input
                                type="number"
                                min={0}
                                value={draft.socialSecurityBase}
                                onChange={(e) => setDraftField(key, "socialSecurityBase", e.target.value)}
                                className="w-28 rounded border border-gray-300 px-2 py-1 text-right text-sm"
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              <input
                                type="number"
                                min={0}
                                value={draft.socialSecurityContribution}
                                onChange={(e) => setDraftField(key, "socialSecurityContribution", e.target.value)}
                                className="w-28 rounded border border-gray-300 px-2 py-1 text-right text-sm"
                              />
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() => saveManual(row)}
                                disabled={savingKey === key}
                                className="rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-white disabled:opacity-50"
                              >
                                {savingKey === key ? "..." : "บันทึก"}
                              </button>
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="px-3 py-2 text-right text-gray-600">{fmt(row.socialSecurityBase)}</td>
                            <td className="px-3 py-2 text-right text-gray-600">{fmt(row.socialSecurityContribution)}</td>
                            <td></td>
                          </>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot className="border-t-2 border-gray-200 bg-gray-50 font-extrabold text-gray-800">
                <tr>
                  <td className="px-4 py-2" colSpan={2}>
                    รวม
                  </td>
                  <td className="px-3 py-2 text-right">{fmt(ssTotal.base)}</td>
                  <td className="px-3 py-2 text-right">{fmt(ssTotal.contribution)}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
