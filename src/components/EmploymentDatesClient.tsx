"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";

type Tab = "branch" | "factory";

interface BranchEmployee {
  id: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  isActive: boolean;
  branchName: string | null;
  hireDate: string | null;
  resignDate: string | null;
}

interface FactoryEmployee {
  id: string;
  name: string;
  position: string | null;
  isActive: boolean;
  hireDate: string | null;
  resignDate: string | null;
}

const EMPLOYEE_TYPE_LABEL: Record<BranchEmployee["employeeType"], string> = {
  ROTATING: "หมุนสาขา",
  FIXED: "ประจำ",
  PART_TIME: "Part-time",
};

export default function EmploymentDatesClient({ canEditBranch, canEditFactory }: { canEditBranch: boolean; canEditFactory: boolean }) {
  const [tab, setTab] = useState<Tab>(canEditBranch ? "branch" : "factory");
  const [branchEmployees, setBranchEmployees] = useState<BranchEmployee[]>([]);
  const [factoryEmployees, setFactoryEmployees] = useState<FactoryEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, { hireDate: string; resignDate: string }>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorId, setErrorId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/employment-dates");
    const data = await res.json();
    if (res.ok) {
      setBranchEmployees(data.branchEmployees);
      setFactoryEmployees(data.factoryEmployees);
      const nextDrafts: Record<string, { hireDate: string; resignDate: string }> = {};
      for (const e of [...data.branchEmployees, ...data.factoryEmployees]) {
        nextDrafts[e.id] = { hireDate: e.hireDate ?? "", resignDate: e.resignDate ?? "" };
      }
      setDrafts(nextDrafts);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function setDraft(id: string, field: "hireDate" | "resignDate", value: string) {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  }

  async function save(id: string, kind: Tab) {
    setBusyId(id);
    setErrorId(null);
    setSavedId(null);
    const draft = drafts[id];
    const res = await fetch(kind === "branch" ? `/api/staff/${id}` : `/api/factory/employees/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hireDate: draft.hireDate || null, resignDate: draft.resignDate || null }),
    });
    setBusyId(null);
    if (!res.ok) {
      const data = await res.json();
      setErrorId(id);
      setErrorMsg(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setSavedId(id);
    setTimeout(() => setSavedId((cur) => (cur === id ? null : cur)), 2000);
    load();
  }

  const tabs: { key: Tab; label: string }[] = [
    ...(canEditBranch ? [{ key: "branch" as const, label: "พนักงานสาขา" }] : []),
    ...(canEditFactory ? [{ key: "factory" as const, label: "พนักงานโรงงาน" }] : []),
  ];

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">เริ่มงาน/ลาออกไม่เต็มเดือน</h1>
      <p className="mb-4 text-sm text-gray-500">
        กรอกวันที่เริ่มงานหรือวันที่ลาออกสำหรับพนักงานที่ทำงานไม่เต็มเดือน — ระบบจะตัดวันที่นอกช่วงนี้ออกจากการนับวันทำงานตอนคำนวณเงินเดือนโดยอัตโนมัติ
        เว้นว่างไว้ถ้าทำงานเต็มเดือนตามปกติ
      </p>

      {tabs.length > 1 && (
        <div className="mb-4 flex gap-2 border-b border-gray-200">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={clsx(
                "border-b-2 px-4 py-2 text-sm font-bold",
                tab === t.key ? "border-brand-600 text-brand-700" : "border-transparent text-gray-400 hover:text-gray-600"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">ชื่อ</th>
                <th className="px-4 py-3">{tab === "branch" ? "ประเภท/สาขา" : "ตำแหน่ง"}</th>
                <th className="px-4 py-3">สถานะ</th>
                <th className="px-4 py-3">วันที่เริ่มงาน</th>
                <th className="px-4 py-3">วันที่ลาออก</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {(tab === "branch" ? branchEmployees : factoryEmployees).map((e) => {
                const draft = drafts[e.id] ?? { hireDate: "", resignDate: "" };
                return (
                  <tr key={e.id} className="border-t border-gray-100">
                    <td className={clsx("px-4 py-2 font-bold", e.isActive ? "text-gray-800" : "text-gray-400")}>{e.name}</td>
                    <td className="px-4 py-2 text-gray-500">
                      {tab === "branch" ? (
                        <>
                          {EMPLOYEE_TYPE_LABEL[(e as BranchEmployee).employeeType]}
                          {(e as BranchEmployee).branchName ? ` — ${(e as BranchEmployee).branchName}` : ""}
                        </>
                      ) : (
                        (e as FactoryEmployee).position ?? "-"
                      )}
                    </td>
                    <td className="px-4 py-2">
                      {e.isActive ? (
                        <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">Active</span>
                      ) : (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-500">ไม่ Active</span>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <input
                        type="date"
                        value={draft.hireDate}
                        onChange={(ev) => setDraft(e.id, "hireDate", ev.target.value)}
                        className="rounded-lg border-2 border-gray-200 px-2 py-1 text-xs font-bold text-gray-800"
                      />
                    </td>
                    <td className="px-4 py-2">
                      <input
                        type="date"
                        value={draft.resignDate}
                        onChange={(ev) => setDraft(e.id, "resignDate", ev.target.value)}
                        className="rounded-lg border-2 border-gray-200 px-2 py-1 text-xs font-bold text-gray-800"
                      />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        onClick={() => save(e.id, tab)}
                        disabled={busyId === e.id}
                        className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-brand-700 disabled:opacity-50"
                      >
                        {busyId === e.id ? "..." : savedId === e.id ? "บันทึกแล้ว ✓" : "บันทึก"}
                      </button>
                      {errorId === e.id && <p className="mt-1 text-xs font-bold text-red-600">{errorMsg}</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
