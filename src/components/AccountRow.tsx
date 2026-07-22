"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ToggleActiveButton from "@/components/ToggleActiveButton";

type Role = "MASTER" | "MANAGER" | "SUPERVISOR" | "HR" | "OFFICER";

interface Account {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
}

const roleLabel: Record<Role, string> = {
  MASTER: "Master (สูงสุด)",
  MANAGER: "Manager",
  SUPERVISOR: "Supervisor",
  HR: "HR",
  OFFICER: "Officer",
};

export default function AccountRow({
  account,
  assignableRoles,
  canManageThisAccount,
}: {
  account: Account;
  assignableRoles: Role[];
  canManageThisAccount: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(account.name);
  const [email, setEmail] = useState(account.email);
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>(account.role);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await fetch(`/api/accounts/${account.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password: password || undefined, role }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setEditing(false);
    setPassword("");
    router.refresh();
  }

  return (
    <>
      <tr className="border-t border-gray-100">
        <td className="px-4 py-2 font-bold text-gray-800">{account.name}</td>
        <td className="px-4 py-2 text-gray-500">{account.email}</td>
        <td className="px-4 py-2">
          {roleLabel[account.role]}
          {account.role === "MASTER" && (
            <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700" title="Master — แก้ไขบัญชีผู้ใช้/สิทธิ์ได้">
              ⭐ Master
            </span>
          )}
        </td>
        <td className="px-4 py-2">
          {canManageThisAccount ? (
            <ToggleActiveButton endpoint={`/api/accounts/${account.id}`} isActive={account.isActive} />
          ) : account.isActive ? (
            <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">เปิดใช้งาน</span>
          ) : (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-500">ปิดใช้งาน</span>
          )}
        </td>
        <td className="px-4 py-2">
          {canManageThisAccount && (
            <button onClick={() => setEditing((v) => !v)} className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
              {editing ? "ยกเลิก" : "แก้ไข"}
            </button>
          )}
        </td>
      </tr>
      {editing && canManageThisAccount && (
        <tr className="border-t border-gray-100 bg-gray-50">
          <td colSpan={5} className="px-4 py-3">
            <form onSubmit={handleSave} className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <input required placeholder="ชื่อ-นามสกุล" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              <input required type="email" placeholder="อีเมล" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              <input type="password" minLength={8} placeholder="รหัสผ่านใหม่ (เว้นว่าง = ไม่เปลี่ยน)" value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {roleLabel[r]}
                  </option>
                ))}
              </select>
              <button type="submit" disabled={loading} className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
                {loading ? "กำลังบันทึก..." : "บันทึก"}
              </button>
              {error && <p className="col-span-full text-xs text-red-600">{error}</p>}
            </form>
          </td>
        </tr>
      )}
    </>
  );
}
