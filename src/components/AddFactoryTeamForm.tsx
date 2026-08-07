"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { teamBadgeClass } from "@/lib/teamColors";

interface TeamOption {
  id: string;
  name: string;
}

export default function AddFactoryTeamForm({ teams }: { teams: TeamOption[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await fetch("/api/factory/teams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "เพิ่มทีมไม่สำเร็จ");
      return;
    }
    setName("");
    router.refresh();
  }

  return (
    <div className="mt-3 rounded-xl border border-gray-200 bg-white p-4">
      <p className="mb-2 text-xs font-bold text-gray-500">ทีมงานโรงงาน (แยกทำงานจากคนอื่น เช่น Candy Team)</p>
      <div className="mb-2 flex flex-wrap gap-2">
        {teams.length === 0 ? (
          <span className="text-xs text-gray-400">ยังไม่มีทีม</span>
        ) : (
          teams.map((t) => (
            <span key={t.id} className={`rounded-full px-3 py-1 text-xs font-bold ${teamBadgeClass(t.name)}`}>
              {t.name}
            </span>
          ))
        )}
      </div>
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          required
          placeholder="ชื่อทีมใหม่ เช่น Candy Team"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <button type="submit" disabled={loading} className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
          {loading ? "กำลังเพิ่ม..." : "+ เพิ่มทีม"}
        </button>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </form>
    </div>
  );
}
