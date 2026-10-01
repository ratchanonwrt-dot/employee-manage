"use client";

import { useCallback, useEffect, useState } from "react";
import DateInput from "@/components/DateInput";

type ShiftStatus = "WORKING" | "OFF" | "AVAILABLE" | "NOT_SCHEDULED";
type ShiftLength = "FULL_DAY" | "HALF_DAY";

interface WeekCell {
  date: string;
  status: ShiftStatus;
  branchId: string | null;
  branchName: string | null;
  shiftLength: ShiftLength;
  specialRateAmount: number | null;
  specialRateHours: number | null;
}

interface PtStaff {
  id: string;
  name: string;
  branchId: string | null;
  allowedBranchIds: string[];
  today: WeekCell;
  week: WeekCell[];
  weekWorkDays: number;
  weekPay: number;
}

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

const WEEKDAY_SHORT = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function cellDisplay(c: WeekCell): { text: string; cls: string } {
  if (c.status === "WORKING") {
    const branchName = c.branchName ?? "?";
    if (c.specialRateAmount != null) {
      return { text: `${branchName} (พิเศษ)`, cls: "bg-purple-100 font-bold text-purple-800" };
    }
    const text = branchName + (c.shiftLength === "HALF_DAY" ? " (½)" : "");
    const cls = c.shiftLength === "HALF_DAY" ? "bg-teal-100 font-bold text-teal-800" : "bg-green-100 font-bold text-green-800";
    return { text, cls };
  }
  if (c.status === "OFF") return { text: "หยุด", cls: "bg-gray-300 font-bold text-gray-600" };
  if (c.status === "AVAILABLE") return { text: "ว่าง", cls: "bg-yellow-100 font-bold text-yellow-800" };
  return { text: "-", cls: "text-gray-300" };
}

type RateMode = "FULL" | "HALF" | "SPECIAL";

export default function PtSchedulePage() {
  const [date, setDate] = useState(todayStr());
  const [staff, setStaff] = useState<PtStaff[]>([]);
  const [weekDates, setWeekDates] = useState<string[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // The "add / edit one person" panel — addingId is the employee currently
  // being placed (either a fresh add or editing an existing entry for today).
  const [addingId, setAddingId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [addBranchId, setAddBranchId] = useState("");
  const [rateMode, setRateMode] = useState<RateMode>("FULL");
  const [specialHours, setSpecialHours] = useState("");
  const [specialAmount, setSpecialAmount] = useState("");
  const [addNote, setAddNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/pt-schedule?date=${date}`);
    const data = await res.json();
    if (res.ok) {
      setStaff(data.staff);
      setWeekDates(data.weekDates);
      setBranches(data.branches);
    }
    setLoading(false);
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  const workingToday = staff.filter((s) => s.today.status === "WORKING");
  const notAddedToday = staff.filter((s) => s.today.status !== "WORKING");

  function optionsFor(s: PtStaff): BranchItem[] {
    return branches.filter((b) => b.id === s.branchId || s.allowedBranchIds.includes(b.id));
  }

  function startAdd() {
    setAddingId("");
    setIsEditing(false);
    setAddBranchId("");
    setRateMode("FULL");
    setSpecialHours("");
    setSpecialAmount("");
    setAddNote("");
    setError(null);
  }

  function startEdit(s: PtStaff) {
    setAddingId(s.id);
    setIsEditing(true);
    setAddBranchId(s.today.branchId ?? "");
    if (s.today.specialRateAmount != null) {
      setRateMode("SPECIAL");
      setSpecialAmount(String(s.today.specialRateAmount));
      setSpecialHours(s.today.specialRateHours != null ? String(s.today.specialRateHours) : "");
    } else {
      setRateMode(s.today.shiftLength === "HALF_DAY" ? "HALF" : "FULL");
      setSpecialAmount("");
      setSpecialHours("");
    }
    setAddNote("");
    setError(null);
  }

  async function submitAdd() {
    if (!addingId) {
      setError("กรุณาเลือกพนักงาน");
      return;
    }
    if (!addBranchId) {
      setError("กรุณาเลือกสาขา");
      return;
    }
    if (rateMode === "SPECIAL" && (!specialAmount || Number(specialAmount) < 0)) {
      setError("กรุณากรอกค่าจ้างพิเศษ");
      return;
    }
    setSaving(true);
    setError(null);
    const res = await fetch("/api/today", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        staffId: addingId,
        date,
        status: "WORKING",
        branchId: addBranchId,
        shiftLength: rateMode === "HALF" ? "HALF_DAY" : "FULL_DAY",
        specialRateAmount: rateMode === "SPECIAL" ? Number(specialAmount) : undefined,
        specialRateHours: rateMode === "SPECIAL" && specialHours ? Number(specialHours) : undefined,
        note: addNote || undefined,
      }),
    });
    setSaving(false);
    if (!res.ok) {
      const data = await res.json();
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setAddingId(null);
    setIsEditing(false);
    load();
  }

  async function remove(s: PtStaff) {
    if (!confirm(`เอา "${s.name}" ออกจากกะวันนี้?`)) return;
    setRemovingId(s.id);
    const res = await fetch("/api/today", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ staffId: s.id, date, status: "NOT_SCHEDULED" }),
    });
    setRemovingId(null);
    if (res.ok) load();
  }

  const addingStaff = staff.find((s) => s.id === addingId);

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">จัดกะพนักงาน Part-time</h1>
      <p className="mb-4 text-sm text-gray-500">
        แสดงเฉพาะคนที่เพิ่มว่ามาทำงานวันนี้ — คนที่ไม่ได้เพิ่มถือว่าไม่ได้มา ยังนับรวมในการเช็คขาดคนของสาขาที่หน้า &quot;วันนี้&quot; เหมือนเดิม
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">วันที่</label>
        <DateInput value={date} onChange={(v) => setDate(v)} className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none" />
      </div>

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : staff.length === 0 ? (
        <p className="text-gray-400">ยังไม่มีพนักงาน Part-time ในระบบ</p>
      ) : (
        <>
          <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">ชื่อ</th>
                  <th className="px-4 py-3">สาขา</th>
                  <th className="px-4 py-3">เรท</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {workingToday.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-gray-400">
                      ยังไม่มีใครมาทำงานวันนี้ — กด &quot;+ เพิ่มคนที่มาวันนี้&quot; ด้านล่าง
                    </td>
                  </tr>
                ) : (
                  workingToday.map((s) => (
                    <tr key={s.id} className="border-t border-gray-100">
                      <td className="px-4 py-2 font-bold text-gray-800">{s.name}</td>
                      <td className="px-4 py-2 text-gray-600">{s.today.branchName}</td>
                      <td className="px-4 py-2">
                        {s.today.specialRateAmount != null ? (
                          <span className="rounded-full bg-purple-100 px-2 py-0.5 text-xs font-bold text-purple-700">
                            พิเศษ {s.today.specialRateAmount.toLocaleString()} บาท{s.today.specialRateHours != null ? ` (${s.today.specialRateHours} ชม.)` : ""}
                          </span>
                        ) : s.today.shiftLength === "HALF_DAY" ? (
                          <span className="rounded-full bg-teal-100 px-2 py-0.5 text-xs font-bold text-teal-700">ครึ่งวัน 400</span>
                        ) : (
                          <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">เต็มวัน</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <button onClick={() => startEdit(s)} className="mr-2 rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600">
                          แก้ไข
                        </button>
                        <button onClick={() => remove(s)} disabled={removingId === s.id} className="rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-red-600 disabled:opacity-50">
                          {removingId === s.id ? "..." : "ลบ"}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {addingId === null ? (
            <button
              onClick={startAdd}
              disabled={notAddedToday.length === 0}
              className="mt-3 rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-brand-700 disabled:opacity-50"
            >
              + เพิ่มคนที่มาวันนี้
            </button>
          ) : (
            <div className="mt-3 rounded-2xl border border-brand-200 bg-brand-50 p-4">
              <h3 className="mb-3 text-sm font-extrabold text-brand-800">{isEditing && addingStaff ? `แก้ไขกะของ ${addingStaff.name}` : "เพิ่มคนที่มาวันนี้"}</h3>
              <div className="flex flex-wrap items-end gap-3">
                {!isEditing && (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-gray-500">พนักงาน</label>
                    <select value={addingId} onChange={(e) => { setAddingId(e.target.value); setAddBranchId(""); }} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                      <option value="">เลือกพนักงาน</option>
                      {notAddedToday.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                {isEditing && addingStaff && (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-gray-500">พนักงาน</label>
                    <input disabled value={addingStaff.name} className="rounded-lg border border-gray-300 bg-gray-100 px-3 py-2 text-sm text-gray-600" />
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-bold text-gray-500">สาขา</label>
                  <select value={addBranchId} onChange={(e) => setAddBranchId(e.target.value)} disabled={!addingId} className="rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50">
                    <option value="">เลือกสาขา</option>
                    {(staff.find((s) => s.id === addingId) ? optionsFor(staff.find((s) => s.id === addingId)!) : []).map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-gray-500">เรท</label>
                  <select value={rateMode} onChange={(e) => setRateMode(e.target.value as RateMode)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
                    <option value="FULL">เต็มวัน (ปกติ)</option>
                    <option value="HALF">ครึ่งวัน 400 (15:00-ปิด)</option>
                    <option value="SPECIAL">พิเศษ (เข้าด่วน — กรอกเอง)</option>
                  </select>
                </div>
                {rateMode === "SPECIAL" && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-gray-500">จำนวนชั่วโมง</label>
                      <input type="number" min={0} step="0.5" value={specialHours} onChange={(e) => setSpecialHours(e.target.value)} className="w-24 rounded-lg border border-gray-300 px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-gray-500">ค่าจ้าง (บาท)</label>
                      <input type="number" min={0} step="1" value={specialAmount} onChange={(e) => setSpecialAmount(e.target.value)} className="w-28 rounded-lg border border-gray-300 px-3 py-2 text-sm" />
                    </div>
                  </>
                )}
                <div className="min-w-[150px] flex-1">
                  <label className="mb-1 block text-xs font-bold text-gray-500">หมายเหตุ</label>
                  <input
                    placeholder={rateMode === "SPECIAL" ? "เหตุผลที่เรียกเข้าด่วน" : "เหตุผล (ถ้ามี)"}
                    value={addNote}
                    onChange={(e) => setAddNote(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  />
                </div>
                <button onClick={submitAdd} disabled={saving} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-extrabold text-white disabled:opacity-50">
                  {saving ? "กำลังบันทึก..." : "บันทึก"}
                </button>
                <button onClick={() => setAddingId(null)} className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-bold text-gray-600">
                  ยกเลิก
                </button>
              </div>
            </div>
          )}

          <h2 className="mb-2 mt-6 text-lg font-bold text-gray-800">ภาพรวมสัปดาห์นี้</h2>
          <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">ชื่อ</th>
                  {weekDates.map((d, i) => (
                    <th key={d} className={`min-w-[110px] px-2 py-3 text-center ${d === date ? "bg-brand-50 text-brand-700" : ""}`}>
                      {WEEKDAY_SHORT[i]}
                      <div className="text-[10px] font-normal normal-case text-gray-400">{Number(d.slice(8, 10))}</div>
                    </th>
                  ))}
                  <th className="px-2 py-3 text-center">รวมวัน</th>
                  <th className="bg-brand-50 px-3 py-3 text-right text-brand-700">รวมเงิน</th>
                </tr>
              </thead>
              <tbody>
                {staff.filter((s) => s.week.some((c) => c.status === "WORKING")).length === 0 ? (
                  <tr>
                    <td colSpan={weekDates.length + 3} className="px-4 py-6 text-center text-gray-400">
                      ยังไม่มีใครมาทำงานสัปดาห์นี้
                    </td>
                  </tr>
                ) : (
                  staff
                    .filter((s) => s.week.some((c) => c.status === "WORKING"))
                    .map((s) => (
                      <tr key={s.id} className="border-t border-gray-100">
                        <td className="whitespace-nowrap px-4 py-2 font-bold text-gray-800">{s.name}</td>
                        {s.week.map((c) => {
                          const d = cellDisplay(c);
                          return (
                            <td
                              key={c.date}
                              title={c.branchName ?? undefined}
                              className={`whitespace-normal break-words px-1.5 py-1 text-center text-xs leading-tight ${d.cls} ${c.date === date ? "ring-2 ring-inset ring-brand-300" : ""}`}
                            >
                              {d.text}
                            </td>
                          );
                        })}
                        <td className="px-2 py-2 text-center font-bold text-gray-700">{s.weekWorkDays}</td>
                        <td className="bg-brand-50 px-3 py-2 text-right font-extrabold text-brand-700">{s.weekPay.toLocaleString()} ฿</td>
                      </tr>
                    ))
                )}
              </tbody>
              {staff.some((s) => s.week.some((c) => c.status === "WORKING")) && (
                <tfoot>
                  <tr className="border-t-2 border-gray-300 bg-gray-50">
                    <td colSpan={weekDates.length + 2} className="px-4 py-3 text-right font-bold text-gray-700">
                      รวมทั้งหมด
                    </td>
                    <td className="bg-brand-100 px-3 py-3 text-right text-lg font-extrabold text-brand-800">
                      {staff.reduce((sum, s) => sum + s.weekPay, 0).toLocaleString()} ฿
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </>
      )}
    </div>
  );
}
