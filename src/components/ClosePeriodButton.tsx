"use client";

import { useState } from "react";

type PeriodType = "BRANCH_PERIOD_1" | "BRANCH_PERIOD_2" | "PART_TIME_WEEKLY" | "FACTORY_PERIOD_1" | "FACTORY_PERIOD_2" | "OFFICE_MONTHLY";

export default function ClosePeriodButton({
  periodType,
  month,
  weekStart,
  disabled,
  disabledReason,
  confirmLabel,
  endpoint = "/api/payroll/periods",
  onClosed,
}: {
  periodType: PeriodType;
  month?: string;
  weekStart?: string;
  disabled?: boolean;
  disabledReason?: string;
  confirmLabel: string;
  endpoint?: string;
  onClosed: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClose() {
    if (!confirm(`ยืนยันปิดรอบ ${confirmLabel}? ยอดจะถูกล็อกถาวร แก้ไขตารางเวรย้อนหลังจะไม่กระทบยอดนี้อีก`)) return;
    setLoading(true);
    setError(null);
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ periodType, month, weekStart }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      if (Array.isArray(data.unconfirmedBranches) && data.unconfirmedBranches.length > 0) {
        setError(`${data.error}: ${data.unconfirmedBranches.join(", ")}`);
      } else if (data.unapprovedScheduleCount > 0 || data.unapprovedAdjustmentCount > 0) {
        setError(`${data.error} (ตารางเข้าเวรค้าง ${data.unapprovedScheduleCount} รายการ, OT/ขาด/ลา/สายค้าง ${data.unapprovedAdjustmentCount} รายการ — ไปกด Approve ที่หน้า "Approve ก่อนปิดรอบ")`);
      } else {
        setError(data.error ?? "ปิดรอบไม่สำเร็จ");
      }
      return;
    }
    onClosed();
  }

  return (
    <div>
      <button
        onClick={handleClose}
        disabled={disabled || loading}
        title={disabled ? disabledReason : undefined}
        className="rounded-full bg-red-600 px-5 py-2 text-sm font-extrabold text-white shadow-sm disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
      >
        {loading ? "กำลังปิดรอบ..." : "🔒 ปิดรอบ"}
      </button>
      {disabled && disabledReason && <p className="mt-1 text-xs font-medium text-orange-600">{disabledReason}</p>}
      {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}
