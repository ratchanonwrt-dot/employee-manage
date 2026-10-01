"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type EmployeeType = "ROTATING" | "FIXED" | "PART_TIME";
interface Person {
  id: string;
  name: string;
  employeeType: EmployeeType;
  allowedBranchIds: string[];
}
interface PanelData {
  canRotate: boolean;
  rotatingCount: number;
  home: Person[];
  named: Person[];
  pickable: Person[];
}

const TYPE_LABEL: Record<EmployeeType, string> = { ROTATING: "1 หอ", FIXED: "2 ตายตัว", PART_TIME: "PT" };
const TYPE_CLASS: Record<EmployeeType, string> = {
  ROTATING: "bg-violet-100 text-violet-700",
  FIXED: "bg-sky-100 text-sky-700",
  PART_TIME: "bg-gray-100 text-gray-600",
};
const TYPE_ORDER: EmployeeType[] = ["ROTATING", "FIXED", "PART_TIME"];

function TypeTag({ type }: { type: EmployeeType }) {
  return <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${TYPE_CLASS[type]}`}>{TYPE_LABEL[type]}</span>;
}

/** Everyone who can work at one branch, editable by name. Naming someone here
 * appends this branch to their own allowed list (same PATCH the staff page
 * uses), so for a หอ person it opens a branch that doesn't take rotating staff
 * in general — "ใส่ชื่อพนักงานตรงสาขานั้นได้เลย". */
export default function BranchStaffPanel({ branchId, canManage }: { branchId: string; canManage: boolean }) {
  const router = useRouter();
  const [data, setData] = useState<PanelData | null>(null);
  const [addId, setAddId] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/branches/${branchId}/staff`, { cache: "no-store" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) setError(body.error ?? "โหลดรายชื่อไม่สำเร็จ");
    else setData(body);
  }, [branchId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function setNamed(person: Person, named: boolean) {
    if (!data) return;
    const nextAllowed = named
      ? [...person.allowedBranchIds, branchId]
      : person.allowedBranchIds.filter((id) => id !== branchId);
    const updated = { ...person, allowedBranchIds: nextAllowed };
    const previous = data;
    // Move the person between lists right away; put it back if the save fails.
    setData({
      ...data,
      named: named ? [...data.named, updated].sort((a, b) => a.name.localeCompare(b.name, "th")) : data.named.filter((p) => p.id !== person.id),
      pickable: named ? data.pickable.filter((p) => p.id !== person.id) : [...data.pickable, updated].sort((a, b) => a.name.localeCompare(b.name, "th")),
    });
    setAddId("");
    setBusyId(person.id);
    setError(null);
    const res = await fetch(`/api/staff/${person.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowedBranchIds: nextAllowed }),
    });
    const body = await res.json().catch(() => ({}));
    setBusyId(null);
    if (!res.ok) {
      setData(previous);
      setError(body.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    router.refresh(); // row badge counts
  }

  if (error && !data) return <p className="text-sm font-bold text-red-600">{error}</p>;
  if (!data) return <p className="text-sm text-gray-400">กำลังโหลดรายชื่อ...</p>;

  const namedRotating = data.named.filter((p) => p.employeeType === "ROTATING").length;

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <section>
        <h4 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-gray-500">พนักงานหอ (ประเภท 1)</h4>
        {data.canRotate ? (
          <p className="rounded-xl bg-green-50 px-3 py-2 text-sm font-bold text-green-700 ring-1 ring-green-200">
            🚆 เดินทางด้วยรถไฟได้ — ไปได้ทุกคน ({data.rotatingCount} คน)
          </p>
        ) : (
          <p className="rounded-xl bg-gray-50 px-3 py-2 text-sm text-gray-600 ring-1 ring-gray-200">
            <b>เดินทางด้วยรถไฟไม่ได้</b>
            {namedRotating > 0 ? ` — ไปได้เฉพาะที่ระบุชื่อ ${namedRotating} คน` : " — เพิ่มชื่อด้านขวาถ้าจะให้บางคนไปได้"}
          </p>
        )}
        <p className="mt-2 text-xs text-gray-400">เปลี่ยนได้ที่ปุ่มในช่อง &quot;เดินทางด้วยรถไฟได้&quot; ของแถว</p>
      </section>

      <section>
        <h4 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-gray-500">พนักงานประจำสาขา ({data.home.length})</h4>
        {data.home.length === 0 ? (
          <p className="text-sm text-gray-400">ไม่มี</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {data.home.map((p) => (
              <li key={p.id} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2 py-1 text-sm ring-1 ring-gray-200">
                <TypeTag type={p.employeeType} />
                {p.name}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h4 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-gray-500">ระบุชื่อให้มาสาขานี้ได้ ({data.named.length})</h4>
        {data.named.length === 0 ? (
          <p className="mb-2 text-sm text-gray-400">ยังไม่มี</p>
        ) : (
          <ul className="mb-2 flex flex-wrap gap-1.5">
            {data.named.map((p) => (
              <li key={p.id} className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 py-1 pl-2 pr-1 text-sm ring-1 ring-amber-200">
                <TypeTag type={p.employeeType} />
                {p.name}
                {canManage && (
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => confirm(`เอา ${p.name} ออกจากสาขานี้?`) && setNamed(p, false)}
                    className="ml-0.5 grid h-6 w-6 place-items-center rounded-md text-gray-400 hover:bg-red-100 hover:text-red-600 disabled:opacity-40"
                    aria-label={`เอา ${p.name} ออก`}
                  >
                    ✕
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManage && (
          <div className="flex gap-2">
            <select
              value={addId}
              onChange={(e) => setAddId(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm"
            >
              <option value="">— เลือกพนักงานที่จะเพิ่ม —</option>
              {TYPE_ORDER.map((t) => {
                const people = data.pickable.filter((p) => p.employeeType === t);
                if (people.length === 0) return null;
                return (
                  <optgroup key={t} label={TYPE_LABEL[t]}>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
            <button
              type="button"
              disabled={!addId || busyId != null}
              onClick={() => {
                const p = data.pickable.find((x) => x.id === addId);
                if (p) void setNamed(p, true);
              }}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
            >
              เพิ่ม
            </button>
          </div>
        )}
        {error && <p className="mt-2 text-xs font-bold text-red-600">{error}</p>}
      </section>
    </div>
  );
}
