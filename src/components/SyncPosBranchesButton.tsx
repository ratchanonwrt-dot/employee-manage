"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface SyncResult {
  ok: boolean;
  error?: string;
  created: { code: string; name: string }[];
  activated: string[];
  linked: string[];
  posInactive: string[];
}

export default function SyncPosBranchesButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function run() {
    setLoading(true);
    setMessage(null);
    const res = await fetch("/api/branches/sync-pos", { method: "POST" });
    const data: SyncResult | { error: string } = await res.json().catch(() => ({ error: "ซิงก์ไม่สำเร็จ" }));
    setLoading(false);
    if (!res.ok || !("created" in data)) {
      setMessage(`ซิงก์ไม่สำเร็จ: ${"error" in data ? data.error : "ไม่ทราบสาเหตุ"}`);
      return;
    }
    const parts: string[] = [];
    if (data.created.length) parts.push(`เพิ่มสาขาใหม่ ${data.created.map((c) => c.name).join(", ")}`);
    if (data.activated.length) parts.push(`เปิดใช้งานกลับ ${data.activated.join(", ")}`);
    if (data.posInactive.length) parts.push(`POS ปิดไปแล้วแต่ที่นี่ยังเปิด: ${data.posInactive.join(", ")}`);
    setMessage(parts.length ? parts.join(" · ") : "ตรงกับ POS อยู่แล้ว ไม่มีอะไรเปลี่ยน");
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={run}
        disabled={loading}
        className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
      >
        {loading ? "กำลังซิงก์..." : "ซิงก์สาขาจาก POS / IMS"}
      </button>
      {message && <span className="text-sm text-gray-600">{message}</span>}
    </div>
  );
}
