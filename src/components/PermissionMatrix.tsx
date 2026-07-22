"use client";

import { useEffect, useState } from "react";
import { PERMISSIONS, CATEGORY_LABEL, type PermissionDef } from "@/lib/permissions";

type Role = "MASTER" | "MANAGER" | "SUPERVISOR" | "HR" | "OFFICER";
const ROLES: Role[] = ["MASTER", "MANAGER", "SUPERVISOR", "HR", "OFFICER"];
const ROLE_LABEL: Record<Role, string> = { MASTER: "Master", MANAGER: "Manager", SUPERVISOR: "Supervisor", HR: "HR", OFFICER: "Officer" };

export default function PermissionMatrix() {
  const [matrix, setMatrix] = useState<Record<Role, Record<string, boolean>> | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/permissions")
      .then((r) => r.json())
      .then((d) => setMatrix(d.matrix));
  }, []);

  async function toggle(role: Role, key: string) {
    if (!matrix) return;
    const nextValue = !matrix[role][key];
    setSavingKey(`${role}:${key}`);
    setError(null);
    setMatrix({ ...matrix, [role]: { ...matrix[role], [key]: nextValue } });
    const res = await fetch("/api/permissions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, key, allowed: nextValue }),
    });
    setSavingKey(null);
    if (!res.ok) {
      setMatrix({ ...matrix, [role]: { ...matrix[role], [key]: !nextValue } });
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "บันทึกไม่สำเร็จ");
    }
  }

  if (!matrix) return <p className="text-sm text-gray-400">กำลังโหลด...</p>;

  const categories = Array.from(new Set(PERMISSIONS.map((p) => p.category))) as PermissionDef["category"][];

  return (
    <div className="space-y-6">
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      {categories.map((category) => (
        <div key={category} className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="bg-gray-50 px-4 py-2 text-sm font-bold text-gray-700">{CATEGORY_LABEL[category]}</div>
          <table className="w-full text-sm">
            <thead className="text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-2">สิทธิ์</th>
                {ROLES.map((role) => (
                  <th key={role} className="px-4 py-2 text-center">
                    {ROLE_LABEL[role]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSIONS.filter((p) => p.category === category).map((perm) => (
                <tr key={perm.key} className="border-t border-gray-100">
                  <td className="px-4 py-2 text-gray-700">{perm.label}</td>
                  {ROLES.map((role) => (
                    <td key={role} className="px-4 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={role === "MASTER" ? true : matrix[role][perm.key] ?? false}
                        disabled={role === "MASTER" || savingKey === `${role}:${perm.key}`}
                        title={role === "MASTER" ? "Master ทำได้ทุกอย่างเสมอ แก้ไม่ได้" : undefined}
                        onChange={() => toggle(role, perm.key)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
