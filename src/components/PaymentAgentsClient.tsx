"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { PaymentAgentInfo } from "@/lib/paymentAgents";
import { bankLabel } from "@/lib/bankLabel";

export interface HolderCandidate {
  id: string;
  name: string;
  bankName: string;
  type: "branch" | "factory";
}

/** ตัวแทนรับเงินโอน: staff without their own bank account are paid into a
 * coworker's account. HR adds those coworkers here; then picks them as the
 * ช่องทางรับเงิน on each member's employee record. */
export default function PaymentAgentsClient({ agents, candidates }: { agents: PaymentAgentInfo[]; candidates: HolderCandidate[] }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [rows, setRows] = useState(agents);
  const [holderKey, setHolderKey] = useState("");
  const [nickname, setNickname] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  // Rows update optimistically on click; each server refresh brings the real counts/labels back.
  useEffect(() => setRows(agents), [agents]);

  function pickHolder(key: string) {
    setHolderKey(key);
    // Suggest the nickname in brackets ("ENT KYAW HTOO (Kyaw)" → "Kyaw"), editable.
    const c = candidates.find((x) => `${x.type}:${x.id}` === key);
    const m = c?.name.match(/\(([^)]+)\)\s*$/);
    if (c && !nickname) setNickname(m ? m[1] : c.name.split(" ")[0]);
  }

  async function add() {
    const [holderType, holderId] = holderKey.split(":");
    setSaving(true);
    setError(null);
    const res = await fetch("/api/payment-agents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, holderType, holderId }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return setError(data.error ?? "เพิ่มไม่สำเร็จ");
    setHolderKey("");
    setNickname("");
    startRefresh(() => router.refresh());
  }

  async function patch(id: string, body: { nickname?: string; isActive?: boolean }) {
    const before = rows;
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...body, label: body.nickname ? r.label.replace(/^บัญชี .*? \(/, `บัญชี ${body.nickname} (`) : r.label } : r)));
    setError(null);
    const res = await fetch(`/api/payment-agents/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setRows(before);
      return setError(data.error ?? "บันทึกไม่สำเร็จ");
    }
    setEditingId(null);
    startRefresh(() => router.refresh());
  }

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">ตัวแทนรับเงินโอน</h1>
      <p className="mb-6 text-sm text-gray-500">
        พนักงานที่ไม่มีบัญชีของตัวเอง ให้โอนเงินเดือนเข้าบัญชีของเพื่อนร่วมงาน (ตัวแทน) — เพิ่มตัวแทนที่นี่
        แล้วไปเลือก &quot;ช่องทางรับเงิน&quot; ในข้อมูลพนักงานแต่ละคน · เลขบัญชีดึงจากข้อมูลพนักงานของตัวแทนเสมอ
        (แก้เลขบัญชีที่ข้อมูลพนักงานของเขา)
      </p>

      <div className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-xs font-bold text-gray-500">
          เจ้าของบัญชี (พนักงานที่มีเลขบัญชีแล้ว)
          <select value={holderKey} onChange={(e) => pickHolder(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-normal text-gray-800">
            <option value="">— เลือกพนักงาน —</option>
            <optgroup label="สาขา">
              {candidates.filter((c) => c.type === "branch").map((c) => (
                <option key={c.id} value={`branch:${c.id}`}>{c.name}{c.bankName ? ` · ${c.bankName}` : ""}</option>
              ))}
            </optgroup>
            <optgroup label="โรงงาน">
              {candidates.filter((c) => c.type === "factory").map((c) => (
                <option key={c.id} value={`factory:${c.id}`}>{c.name}{c.bankName ? ` · ${c.bankName}` : ""}</option>
              ))}
            </optgroup>
          </select>
        </label>
        <label className="flex w-40 flex-col gap-1 text-xs font-bold text-gray-500">
          ชื่อเรียก
          <input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="เช่น Floy" className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-normal text-gray-800" />
        </label>
        <button
          type="button"
          disabled={saving || !holderKey || !nickname.trim()}
          onClick={add}
          className="min-h-10 rounded-lg bg-brand-600 px-5 text-sm font-bold text-white disabled:opacity-40"
        >
          {saving ? "กำลังเพิ่ม..." : "+ เพิ่มตัวแทน"}
        </button>
      </div>

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}

      <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">ช่องทาง</th>
              <th className="px-4 py-3">เจ้าของบัญชี</th>
              <th className="px-4 py-3">ธนาคาร</th>
              <th className="px-4 py-3">เลขบัญชี</th>
              <th className="px-4 py-3 text-center">รับเงินผ่านบัญชีนี้</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className={`border-t border-gray-100 ${a.isActive ? "" : "bg-gray-50 text-gray-400"}`}>
                <td className="px-4 py-2 font-bold text-gray-800">
                  {editingId === a.id ? (
                    <span className="flex gap-1">
                      <input value={editName} onChange={(e) => setEditName(e.target.value)} className="w-28 rounded border border-gray-300 px-2 py-1 text-sm" />
                      <button type="button" onClick={() => patch(a.id, { nickname: editName })} className="rounded bg-brand-600 px-2 text-xs font-bold text-white">บันทึก</button>
                      <button type="button" onClick={() => setEditingId(null)} className="rounded bg-gray-100 px-2 text-xs">ยกเลิก</button>
                    </span>
                  ) : (
                    <>
                      {a.label}
                      {!a.isActive && <span className="ml-2 rounded-full bg-gray-200 px-2 py-0.5 text-[11px] text-gray-600">ปิดใช้งาน</span>}
                    </>
                  )}
                </td>
                <td className="px-4 py-2 text-gray-600">
                  {a.holderName} <span className="text-xs text-gray-400">({a.holderCategory})</span>
                  {!a.holderActive && <span className="ml-1 text-xs font-bold text-red-600">⚠ ลาออกแล้ว</span>}
                </td>
                <td className="px-4 py-2 text-gray-600">{bankLabel(a.bankName) || "-"}</td>
                <td className="px-4 py-2 tabular-nums text-gray-600">
                  {a.bankAccountNumber || <span className="font-bold text-red-600">⚠ ยังไม่มีเลขบัญชี</span>}
                </td>
                <td className="px-4 py-2 text-center font-bold text-gray-700">{a.memberCount} คน</td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  {editingId !== a.id && (
                    <button type="button" onClick={() => { setEditingId(a.id); setEditName(a.nickname); }} className="mr-1 rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-bold text-gray-600">
                      แก้ชื่อ
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => patch(a.id, { isActive: !a.isActive })}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${a.isActive ? "bg-white text-red-600 ring-1 ring-red-200" : "bg-white text-green-700 ring-1 ring-green-300"}`}
                  >
                    {a.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
