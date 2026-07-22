"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ToggleActiveButton from "@/components/ToggleActiveButton";

interface Branch {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  canRotate: boolean;
  transportPerTrip: number | null;
  monRequired: number;
  tueRequired: number;
  wedRequired: number;
  thuRequired: number;
  friRequired: number;
  satRequired: number;
  sunRequired: number;
}

const DAY_FIELDS = [
  ["monRequired", "จ"],
  ["tueRequired", "อ"],
  ["wedRequired", "พ"],
  ["thuRequired", "พฤ"],
  ["friRequired", "ศ"],
  ["satRequired", "ส"],
  ["sunRequired", "อา"],
] as const;

export default function BranchRow({ branch, role }: { branch: Branch; role?: string }) {
  const router = useRouter();
  const isManager = role === "BRANCH_MANAGER";
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState({
    monRequired: branch.monRequired,
    tueRequired: branch.tueRequired,
    wedRequired: branch.wedRequired,
    thuRequired: branch.thuRequired,
    friRequired: branch.friRequired,
    satRequired: branch.satRequired,
    sunRequired: branch.sunRequired,
  });
  const [canRotate, setCanRotate] = useState(branch.canRotate);
  const [transportPerTrip, setTransportPerTrip] = useState(branch.transportPerTrip != null ? String(branch.transportPerTrip) : "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/branches/${branch.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        isManager
          ? { ...values, canRotate }
          : {
              ...values,
              canRotate,
              transportPerTrip: transportPerTrip ? Number(transportPerTrip) : null,
            }
      ),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setEditing(false);
    router.refresh();
  }

  return (
    <tr className="border-t border-gray-100 hover:bg-gray-50">
      <td className="px-3 py-2 font-mono font-bold text-brand-700">{branch.code}</td>
      <td className="px-3 py-2 font-bold text-gray-800">{branch.name}</td>
      {DAY_FIELDS.map(([field]) =>
        editing ? (
          <td key={field} className="px-1 py-2">
            <input
              type="number"
              min={0}
              max={99}
              value={values[field]}
              onChange={(e) => setValues((v) => ({ ...v, [field]: Number(e.target.value) }))}
              className="w-12 rounded border border-gray-300 px-1 py-1 text-center text-sm"
            />
          </td>
        ) : (
          <td key={field} className="px-3 py-2 text-center">
            <span className={`font-extrabold ${branch[field] === 0 ? "text-gray-300" : branch[field] >= 2 ? "text-brand-700" : "text-gray-600"}`}>
              {branch[field]}
            </span>
          </td>
        )
      )}
      <td className="px-3 py-2 text-center">
        {editing ? (
          <input type="checkbox" checked={canRotate} onChange={(e) => setCanRotate(e.target.checked)} />
        ) : branch.canRotate ? (
          <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">ได้</span>
        ) : (
          <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-500">ตายตัว</span>
        )}
      </td>
      <td className="px-3 py-2 text-center">
        {editing && !isManager ? (
          <input
            type="number"
            min={0}
            step="0.01"
            value={transportPerTrip}
            onChange={(e) => setTransportPerTrip(e.target.value)}
            className="w-20 rounded border border-gray-300 px-1 py-1 text-center text-sm"
          />
        ) : (
          <span className="text-gray-500">{branch.transportPerTrip != null ? Number(branch.transportPerTrip).toLocaleString() : "-"}</span>
        )}
      </td>
      <td className="px-3 py-2">
        {isManager ? (
          branch.isActive ? (
            <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">เปิดใช้งาน</span>
          ) : (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-500">ปิดใช้งาน</span>
          )
        ) : (
          <ToggleActiveButton endpoint={`/api/branches/${branch.id}`} isActive={branch.isActive} />
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2">
        {editing ? (
          <>
            <button onClick={handleSave} disabled={loading} className="rounded-full bg-brand-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50">
              {loading ? "..." : "บันทึก"}
            </button>
            <button onClick={() => setEditing(false)} className="ml-1 rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600">
              ยกเลิก
            </button>
          </>
        ) : (
          <button onClick={() => setEditing(true)} className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
            แก้ไข
          </button>
        )}
        {error && <p className="text-xs text-red-600">{error}</p>}
      </td>
    </tr>
  );
}
