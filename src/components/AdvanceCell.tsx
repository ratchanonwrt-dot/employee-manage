"use client";

import { useEffect, useState } from "react";

/** The เงินเดือนล่วงหน้า cell in a payroll table — click the amount, type a new
 * one, and it saves an ADVANCE ledger entry for that employee+period. Read-only
 * (plain text) when the period is closed or the user can't edit. */
export default function AdvanceCell({
  category,
  employeeId,
  rangeEnd,
  amount,
  editable,
  onSaved,
}: {
  category: "branch" | "factory" | "office";
  employeeId: string;
  rangeEnd: string; // YYYY-MM-DD — last day of the period being shown
  amount: number;
  editable: boolean;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(amount || ""));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A reload (or period switch) brings fresh numbers — don't keep showing the
  // stale draft the previous row had.
  useEffect(() => {
    setValue(String(amount || ""));
  }, [amount]);

  async function save() {
    const next = Number(value) || 0;
    if (next === amount) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setError(null);
    const res = await fetch("/api/payroll/advance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category, employeeId, rangeEnd, amount: next }),
    });
    setSaving(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setEditing(false);
    onSaved();
  }

  if (!editable) {
    return amount > 0 ? <span className="text-red-600">-{amount.toLocaleString()} ฿</span> : <span className="text-gray-400">-</span>;
  }

  if (!editing) {
    return (
      <button
        onClick={() => setEditing(true)}
        title="คลิกเพื่อแก้ไขเงินเดือนล่วงหน้า"
        className="rounded px-1 hover:bg-gray-100"
      >
        {amount > 0 ? <span className="text-red-600">-{amount.toLocaleString()} ฿</span> : <span className="text-gray-300">+ เพิ่ม</span>}
      </button>
    );
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <input
        type="number"
        min={0}
        step="1"
        autoFocus
        value={value}
        disabled={saving}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") {
            setValue(String(amount || ""));
            setEditing(false);
          }
        }}
        className="w-24 rounded border border-brand-300 px-2 py-1 text-right text-sm focus:border-brand-500 focus:outline-none"
      />
      {error && <span className="text-[10px] font-bold text-red-600">{error}</span>}
    </span>
  );
}
