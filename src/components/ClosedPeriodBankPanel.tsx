"use client";

import { useEffect, useState } from "react";

interface AccountSummaryEntry {
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  total: number;
  members: { name: string; amount: number }[];
}

/** Shown under the Export CSV button once a period is closed — warns about
 * employees missing bank details, and calls out accounts shared by more than
 * one employee so whoever reviews the export knows the transfer amount is a
 * combined total the recipients will split themselves. */
export default function ClosedPeriodBankPanel({ payrollRunId }: { payrollRunId: string }) {
  const [missingBankDetails, setMissingBankDetails] = useState<string[]>([]);
  const [accountSummary, setAccountSummary] = useState<AccountSummaryEntry[]>([]);

  useEffect(() => {
    fetch(`/api/payroll/periods/${payrollRunId}`)
      .then((r) => r.json())
      .then((data) => {
        setMissingBankDetails(data.missingBankDetails ?? []);
        setAccountSummary(data.accountSummary ?? []);
      });
  }, [payrollRunId]);

  const sharedAccounts = accountSummary.filter((a) => a.members.length > 1);

  if (missingBankDetails.length === 0 && sharedAccounts.length === 0) return null;

  return (
    <div className="flex w-full flex-col gap-2">
      {missingBankDetails.length > 0 && (
        <span className="w-fit rounded-full bg-orange-100 px-3 py-1 text-xs font-bold text-orange-700">⚠ ยังไม่มีเลขบัญชี: {missingBankDetails.join(", ")}</span>
      )}
      {sharedAccounts.length > 0 && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 p-3">
          <p className="mb-2 text-xs font-bold text-teal-800">🔗 บัญชีที่ใช้ร่วมกันหลายคน — ในไฟล์ Export ยอดจะรวมเป็นก้อนเดียว ต้องไปแบ่งกันเอง</p>
          <ul className="space-y-1 text-xs text-teal-900">
            {sharedAccounts.map((a) => (
              <li key={a.bankAccountNumber}>
                <span className="font-bold">
                  {a.bankName} {a.bankAccountNumber} ({a.bankAccountName})
                </span>
                : รวม {a.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ฿ ={" "}
                {a.members.map((m) => `${m.name} ${m.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}฿`).join(" + ")}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
