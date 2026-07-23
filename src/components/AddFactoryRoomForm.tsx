"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Location = "INSIDE_FACTORY" | "OUTSIDE_FACTORY";

export default function AddFactoryRoomForm() {
  const router = useRouter();
  const [roomNumber, setRoomNumber] = useState("");
  const [location, setLocation] = useState<Location>("OUTSIDE_FACTORY");
  const [capacity, setCapacity] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await fetch("/api/factory/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roomNumber,
        location,
        capacity: capacity ? Number(capacity) : undefined,
        notes: notes || undefined,
      }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "เพิ่มห้องไม่สำเร็จ");
      return;
    }
    setRoomNumber("");
    setCapacity("");
    setNotes("");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3 rounded-xl border border-gray-200 bg-white p-4 md:grid-cols-5">
      <input required placeholder="เลขห้อง" value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <select value={location} onChange={(e) => setLocation(e.target.value as Location)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
        <option value="OUTSIDE_FACTORY">นอกโรงงาน</option>
        <option value="INSIDE_FACTORY">ในโรงงาน</option>
      </select>
      <input type="number" min={0} placeholder="ความจุ (คน)" value={capacity} onChange={(e) => setCapacity(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <input placeholder="หมายเหตุ" value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <button type="submit" disabled={loading} className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
        {loading ? "กำลังเพิ่ม..." : "เพิ่มห้อง"}
      </button>
      {error && <p className="col-span-full text-xs text-red-600">{error}</p>}
    </form>
  );
}
