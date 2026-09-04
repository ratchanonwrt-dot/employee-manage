"use client";

import { useState } from "react";

/** "ยกเลิกการปิดรอบ" — the only way to edit a period again once it's been
 * permanently closed. Manager-only (payroll.period.reopen) on purpose: this
 * throws away the frozen snapshot entirely, so whatever gets re-closed later
 * may land on different numbers if the underlying data changed in between. */
export default function ReopenPeriodButton({
  payrollRunId,
  endpoint = "/api/payroll/periods",
  onReopened,
}: {
  payrollRunId: string;
  endpoint?: string;
  onReopened: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleReopen() {
    if (
      !confirm(
        "ยกเลิกการปิดรอบนี้เลยไหม? ยอดที่ล็อกไว้จะถูกลบทิ้งทั้งหมด กลับไปเป็นยอดคำนวณสดที่แก้ไขได้ — ถ้าเคย Export หรือส่งสลิปไปแล้ว ไฟล์เหล่านั้นจะไม่ตรงกับยอดใหม่หลังแก้ไข ต้อง Export ใหม่อีกครั้งหลังปิดรอบใหม่"
      )
    )
      return;
    setLoading(true);
    setError(null);
    const res = await fetch(`${endpoint}/${payrollRunId}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "ยกเลิกการปิดรอบไม่สำเร็จ");
      return;
    }
    onReopened();
  }

  return (
    <div>
      <button
        onClick={handleReopen}
        disabled={loading}
        className="rounded-full bg-white px-4 py-2 text-sm font-extrabold text-red-600 shadow-sm ring-1 ring-inset ring-red-200 disabled:opacity-50"
      >
        {loading ? "กำลังยกเลิก..." : "↩️ ยกเลิกการปิดรอบ (แก้ไขยอด)"}
      </button>
      {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}
