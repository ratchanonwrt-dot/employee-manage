"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { teamBadgeClass } from "@/lib/teamColors";

interface TeamOption {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
}

/** Teams are also where a shift lives: some teams work days, some work nights,
 * and the night window wraps past midnight. These hours are not cosmetic — they
 * decide which DAY a punch counts for and whether someone was late, so they are
 * edited here rather than buried in a settings page nobody opens. */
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
      <p className="mb-1 text-xs font-bold text-gray-500">ทีมงานโรงงาน + เวลาเข้ากะ</p>
      <p className="mb-3 text-xs text-gray-400">
        เวลากะใช้ตัดสินว่ามาสายกี่นาที และการสแกนแต่ละครั้งเป็นงานของวันไหน — ทีมกะกลางคืน (เช่น 17:00-05:00)
        ระบบจะนับทั้งกะเป็นงานของวันที่เข้ากะ
      </p>

      <div className="mb-3 flex flex-col gap-2">
        {teams.length === 0 ? (
          <span className="text-xs text-gray-400">ยังไม่มีทีม</span>
        ) : (
          teams.map((t) => <TeamShiftRow key={t.id} team={t} />)
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-gray-100 pt-3">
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

function TeamShiftRow({ team }: { team: TeamOption }) {
  const router = useRouter();
  const [startTime, setStartTime] = useState(team.startTime);
  const [endTime, setEndTime] = useState(team.endTime);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = startTime !== team.startTime || endTime !== team.endTime;
  const overnight = endTime <= startTime;

  async function save() {
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/factory/teams/${team.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startTime, endTime }),
    });
    setSaving(false);
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-gray-50 px-3 py-2">
      <span className={`rounded-full px-3 py-1 text-xs font-bold ${teamBadgeClass(team.name)}`}>{team.name}</span>

      <label className="text-xs text-gray-500">เข้า</label>
      <input
        type="time"
        value={startTime}
        onChange={(e) => setStartTime(e.target.value)}
        className="rounded border border-gray-300 px-2 py-1 text-xs"
      />
      <label className="text-xs text-gray-500">ออก</label>
      <input
        type="time"
        value={endTime}
        onChange={(e) => setEndTime(e.target.value)}
        className="rounded border border-gray-300 px-2 py-1 text-xs"
      />

      {overnight && (
        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-700">ข้ามคืน</span>
      )}

      {dirty && (
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-white disabled:opacity-50"
        >
          {saving ? "..." : "บันทึก"}
        </button>
      )}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}
