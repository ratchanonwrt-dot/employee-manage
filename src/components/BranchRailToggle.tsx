"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/** "เดินทางด้วยรถไฟได้" (Branch.canRotate) — whether dorm staff (type 1) can
 * commute to this branch, i.e. any of them may be scheduled here. One tap
 * flips it straight from the list (no "แก้ไข" mode), shown immediately and
 * rolled back if the save fails. */
export default function BranchRailToggle({
  branchId,
  canRotate,
  namedRotatingCount,
  canEdit,
}: {
  branchId: string;
  canRotate: boolean;
  namedRotatingCount: number;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [, startRefresh] = useTransition();
  const [value, setValue] = useState(canRotate);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setValue(canRotate), [canRotate]);

  async function toggle() {
    const next = !value;
    setValue(next);
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/branches/${branchId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ canRotate: next }),
    });
    setSaving(false);
    if (!res.ok) {
      setValue(!next);
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    startRefresh(() => router.refresh());
  }

  const label = value ? "🚆 ได้" : "ไม่ได้";
  const tone = value
    ? "border-green-300 bg-green-100 text-green-800 hover:bg-green-200"
    : "border-gray-200 bg-gray-100 text-gray-500 hover:bg-gray-200";

  return (
    <div className="flex flex-col items-center gap-1">
      {canEdit ? (
        <button
          type="button"
          role="switch"
          aria-checked={value}
          disabled={saving}
          onClick={toggle}
          title={value ? "กดเพื่อเปลี่ยนเป็น: เดินทางด้วยรถไฟไม่ได้" : "กดเพื่อเปลี่ยนเป็น: เดินทางด้วยรถไฟได้"}
          className={`inline-flex min-h-9 min-w-[5.5rem] items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-extrabold transition active:scale-95 disabled:opacity-60 ${tone}`}
        >
          <span className={`h-2.5 w-2.5 rounded-full ${value ? "bg-green-500" : "bg-gray-300"}`} />
          {label}
        </button>
      ) : (
        <span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${tone}`}>{label}</span>
      )}
      {!value && namedRotatingCount > 0 && (
        <span className="whitespace-nowrap text-[11px] font-bold text-amber-700">เฉพาะที่ระบุชื่อ {namedRotatingCount} คน</span>
      )}
      {error && <span className="text-[11px] font-bold text-red-600">{error}</span>}
    </div>
  );
}
