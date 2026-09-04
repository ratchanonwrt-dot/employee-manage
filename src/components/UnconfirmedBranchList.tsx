"use client";

import { useState } from "react";

interface BranchConfirmationRow {
  branchId: string;
  code: string;
  name: string;
  confirmed: boolean;
  confirmedByName: string | null;
}

type PeriodType = "BRANCH_PERIOD_1" | "BRANCH_PERIOD_2" | "PART_TIME_WEEKLY";

/** Lets whoever is about to close the period (Manager/HR, gated by
 * payroll.branchReview.confirm) confirm a still-unconfirmed branch right here
 * instead of hunting it down on "ตรวจสอบข้อมูลสาขา" first — for when a branch
 * genuinely has nothing left to fix and is just holding up the close. */
export default function UnconfirmedBranchList({
  rows,
  canConfirm,
  periodType,
  month,
  weekStart,
  onConfirmed,
}: {
  rows: BranchConfirmationRow[];
  canConfirm: boolean;
  periodType: PeriodType;
  month?: string;
  weekStart?: string;
  onConfirmed: () => void;
}) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const unconfirmed = rows.filter((r) => !r.confirmed);
  if (unconfirmed.length === 0) return null;

  async function confirmBranch(branchId: string, name: string) {
    if (!confirm(`ยืนยันข้อมูลแทนสาขา "${name}" เลยไหม? ใช้เมื่อสาขานี้ไม่มีอะไรต้องแก้แล้วจริงๆ`)) return;
    setConfirmingId(branchId);
    await fetch("/api/payroll/branch-confirmations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ branchId, periodType, month, weekStart }),
    });
    setConfirmingId(null);
    onConfirmed();
  }

  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <span className="text-xs font-bold text-gray-500">สาขาที่ยังไม่ยืนยัน:</span>
      {unconfirmed.map((b) => (
        <span key={b.branchId} className="flex items-center gap-1.5 rounded-full bg-orange-50 py-1 pl-3 pr-1 text-xs font-bold text-orange-700">
          {b.name}
          {canConfirm && (
            <button
              onClick={() => confirmBranch(b.branchId, b.name)}
              disabled={confirmingId === b.branchId}
              className="rounded-full bg-orange-600 px-2 py-0.5 text-[11px] font-bold text-white disabled:opacity-50"
            >
              {confirmingId === b.branchId ? "..." : "ยืนยันแทน"}
            </button>
          )}
        </span>
      ))}
    </div>
  );
}
