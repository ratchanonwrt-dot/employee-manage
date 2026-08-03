"use client";

import { useRouter } from "next/navigation";

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

export default function BranchLogFilter({ branches, selectedBranchId }: { branches: BranchOption[]; selectedBranchId: string }) {
  const router = useRouter();

  return (
    <select
      value={selectedBranchId}
      onChange={(e) => router.push(e.target.value ? `/staff/log?branchId=${e.target.value}` : "/staff/log")}
      className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none"
    >
      <option value="">ทุกสาขา</option>
      {branches.map((b) => (
        <option key={b.id} value={b.id}>
          {b.code} — {b.name}
        </option>
      ))}
    </select>
  );
}
