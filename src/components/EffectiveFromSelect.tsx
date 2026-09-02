"use client";

import { payPeriodOptions } from "@/lib/payPeriods";

/** "มีผลตั้งแต่งวด …" — shown next to a salary / daily-rate field the moment
 * its value differs from what's saved, so a raise typed after a period has
 * ended can still be aimed at that period (or at a future one) instead of
 * silently applying from the moment it was typed. */
export default function EffectiveFromSelect({
  kind,
  value,
  onChange,
}: {
  kind: "half" | "month";
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="col-span-full flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <span className="font-bold">เงินเดือนใหม่มีผลตั้งแต่</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="rounded border border-amber-300 bg-white px-2 py-1 text-sm">
        {payPeriodOptions(kind).map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="text-xs text-amber-700">งวดก่อนหน้านั้นยังคิดด้วยเงินเดือนเดิม</span>
    </label>
  );
}
