"use client";

import { useCallback, useEffect, useState } from "react";

type Status = "WORKING" | "OFF" | null;
type Position = "PACKING" | "MACHINE" | "STOCK" | "RECIPE" | "OFFICER";

interface AttendanceRow {
  id: string;
  name: string;
  position: Position | null;
  roomNumber: string | null;
  status: Status;
  otHours: number;
  note: string | null;
  /** Enrollment number on the fingerprint terminal — null until HR maps it. */
  scannerUserId: string | null;
  teamName: string | null;
  /** This person's shift window, from their team. Night teams wrap past
   * midnight (17:00–05:00), which is why it's shown next to the times. */
  startTime: string;
  endTime: string;
  /** True when these hours are this person's own, not their team's. */
  shiftPerPerson: boolean;
  firstInAt: string | null;
  lastOutAt: string | null;
  lateMinutes: number | null;
}

/** A number the terminal reported that no employee claims yet. */
interface UnmappedScannerId {
  scannerUserId: string;
  count: number;
  lastAt: string;
}

function timeLabel(iso: string | null) {
  if (!iso) return "-";
  return new Date(iso).toLocaleTimeString("th-TH", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const positionLabel: Record<Position, string> = {
  PACKING: "Packing",
  MACHINE: "Machine",
  STOCK: "Stock",
  RECIPE: "Recipe",
  OFFICER: "Officer",
};

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export default function FactoryAttendancePage() {
  const [date, setDate] = useState(todayStr());
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [unmapped, setUnmapped] = useState<UnmappedScannerId[]>([]);
  const [showImport, setShowImport] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusValue, setStatusValue] = useState<Status>("WORKING");
  const [otHoursValue, setOtHoursValue] = useState("0");
  const [noteValue, setNoteValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/factory/attendance?date=${date}`);
    const data = await res.json();
    if (res.ok) {
      setRows(data.employees);
      setUnmapped(data.unmappedScannerIds ?? []);
    }
    setLoading(false);
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  function startEdit(row: AttendanceRow) {
    setEditingId(row.id);
    setStatusValue(row.status ?? "WORKING");
    setOtHoursValue(String(row.otHours ?? 0));
    setNoteValue(row.note ?? "");
  }

  async function save(employeeId: string) {
    setError(null);
    const res = await fetch("/api/factory/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employeeId,
        date,
        status: statusValue ?? "WORKING",
        otHours: otHoursValue ? Number(otHoursValue) : 0,
        note: noteValue || undefined,
      }),
    });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setEditingId(null);
    load();
  }

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">เวลาทำงาน/OT พนักงานโรงงาน</h1>
      <p className="mb-4 text-sm text-gray-500">
        เลือกวันที่แล้วบันทึกว่าใครทำงาน/หยุด และมี OT กี่ชั่วโมง — บันทึก OT/ขาด/ลา/เบิก ที่กระทบเงินเดือนได้ที่หน้า &quot;OT/ขาด/ลา/เบิก&quot;
        <br />
        กะข้ามคืนจะถูกนับเป็นงานของ&quot;วันที่เข้ากะ&quot; เช่น เข้า 17:00 วันจันทร์ ออก 05:00 วันอังคาร = งานของวันจันทร์ —
        ตั้งเวลากะของแต่ละทีมได้ที่หน้า พนักงานโรงงาน
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">วันที่</label>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none" />
        <button
          type="button"
          onClick={() => setShowImport(true)}
          className="ml-auto rounded-lg bg-gray-100 px-3 py-2 text-sm font-bold text-gray-700"
        >
          นำเข้าไฟล์จากเครื่องสแกน (USB)
        </button>
      </div>

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>}

      {showImport && <ImportDialog onClose={() => setShowImport(false)} onImported={load} />}

      {unmapped.length > 0 && (
        <UnmappedPanel items={unmapped} employees={rows} onMapped={load} />
      )}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">ชื่อ</th>
                <th className="px-4 py-3">ตำแหน่ง</th>
                <th className="px-4 py-3">ห้อง</th>
                <th className="px-4 py-3">สแกนเข้า</th>
                <th className="px-4 py-3">สแกนออก</th>
                <th className="px-4 py-3">สถานะวันนี้</th>
                <th className="px-4 py-3 text-center">OT (ชม.)</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-gray-400">
                    ยังไม่มีพนักงานโรงงาน
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100">
                    <td className="px-4 py-2">
                      <p className="font-bold text-gray-800">{r.name}</p>
                      <p className="text-xs text-gray-400">
                        {r.teamName ?? "ไม่มีทีม"} · กะ {r.startTime}-{r.endTime}
                        {r.endTime <= r.startTime && " (ข้ามคืน)"}
                        {r.shiftPerPerson && " · ตั้งเฉพาะคนนี้"}
                      </p>
                    </td>
                    <td className="px-4 py-2 text-gray-500">{r.position ? positionLabel[r.position] : "-"}</td>
                    <td className="px-4 py-2 text-gray-500">{r.roomNumber ?? "-"}</td>
                    <td className="px-4 py-2 font-bold tabular-nums text-gray-700">
                      {timeLabel(r.firstInAt)}
                      {r.lateMinutes ? (
                        <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                          สาย {r.lateMinutes} น.
                        </span>
                      ) : null}
                      {!r.scannerUserId && (
                        <span className="ml-1 text-xs font-normal text-gray-300">ยังไม่ผูกรหัสสแกน</span>
                      )}
                    </td>
                    <td className="px-4 py-2 font-bold tabular-nums text-gray-700">{timeLabel(r.lastOutAt)}</td>
                    <td className="px-4 py-2">
                      {r.status === "WORKING" ? (
                        <span className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-800">ทำงาน</span>
                      ) : r.status === "OFF" ? (
                        <span className="rounded-full bg-gray-200 px-2.5 py-1 text-xs font-bold text-gray-600">หยุด</span>
                      ) : (
                        <span className="text-xs text-gray-300">ยังไม่บันทึก</span>
                      )}
                      {r.otHours > 0 && <span className="ml-1 rounded-full bg-purple-100 px-2 py-0.5 text-xs font-bold text-purple-700">OT {r.otHours} ชม.</span>}
                    </td>
                    <td className="px-4 py-2 text-center text-gray-500">{r.otHours || "-"}</td>
                    <td className="px-4 py-2 text-right">
                      {editingId === r.id ? (
                        <div className="flex items-center justify-end gap-1">
                          <select value={statusValue ?? "WORKING"} onChange={(e) => setStatusValue(e.target.value as Status)} className="rounded border border-gray-300 px-1 py-1 text-xs">
                            <option value="WORKING">ทำงาน</option>
                            <option value="OFF">หยุด</option>
                          </select>
                          <input
                            type="number"
                            min={0}
                            max={24}
                            step="0.5"
                            value={otHoursValue}
                            onChange={(e) => setOtHoursValue(e.target.value)}
                            className="w-14 rounded border border-gray-300 px-1 py-1 text-xs"
                            title="ชั่วโมง OT"
                          />
                          <input placeholder="หมายเหตุ" value={noteValue} onChange={(e) => setNoteValue(e.target.value)} className="w-20 rounded border border-gray-300 px-1 py-1 text-xs" />
                          <button onClick={() => save(r.id)} className="rounded-full bg-brand-600 px-2 py-1 text-xs text-white">
                            บันทึก
                          </button>
                          <button onClick={() => setEditingId(null)} className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-600">
                            ยกเลิก
                          </button>
                        </div>
                      ) : (
                        <button onClick={() => startEdit(r)} className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-600">
                          บันทึกวันนี้
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Enrollment numbers the terminal reported that no employee claims yet.
 *
 * This is the whole setup flow for a new hire: enroll their finger on the
 * device, have them scan once, and their number shows up here to be attached to
 * a name — at which point every punch already recorded under that number
 * attaches too (see the factory employee PATCH route). */
function UnmappedPanel({
  items,
  employees,
  onMapped,
}: {
  items: UnmappedScannerId[];
  employees: AttendanceRow[];
  onMapped: () => void;
}) {
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function assign(scannerUserId: string, employeeId: string) {
    if (!employeeId) return;
    setSaving(scannerUserId);
    setError(null);
    const res = await fetch(`/api/factory/employees/${employeeId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scannerUserId }),
    });
    setSaving(null);
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "ผูกรหัสไม่สำเร็จ");
      return;
    }
    onMapped();
  }

  return (
    <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
      <h2 className="text-sm font-extrabold text-amber-900">
        มีการสแกนจากรหัสที่ยังไม่รู้ว่าเป็นใคร ({items.length})
      </h2>
      <p className="mt-1 text-xs text-amber-800">
        เลือกชื่อพนักงานให้ตรงกับรหัสบนเครื่องสแกน — ระบบจะย้อนไปผูกการสแกนครั้งก่อนๆ ของรหัสนี้ให้อัตโนมัติ
        และจัดวันทำงานใหม่ตามกะของทีมที่พนักงานคนนั้นสังกัด
      </p>
      {error && <p className="mt-2 text-xs font-bold text-red-600">{error}</p>}

      <div className="mt-3 flex flex-col gap-2">
        {items.map((item) => (
          <div key={item.scannerUserId} className="flex flex-wrap items-center gap-2 rounded-xl bg-white px-3 py-2">
            <span className="font-bold text-gray-800">รหัส {item.scannerUserId}</span>
            <span className="text-xs text-gray-500">
              สแกน {item.count} ครั้ง · ล่าสุด {timeLabel(item.lastAt)} น.
            </span>
            <select
              defaultValue=""
              disabled={saving === item.scannerUserId}
              onChange={(e) => assign(item.scannerUserId, e.target.value)}
              className="ml-auto rounded-lg border border-gray-300 px-2 py-1 text-sm"
            >
              <option value="">— เลือกพนักงาน —</option>
              {employees
                .filter((e) => !e.scannerUserId)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ImportPreview {
  fileName: string;
  received: number;
  inserted: number;
  skipped: number;
  unmapped: string[];
  perScannerId: {
    scannerUserId: string;
    count: number;
    firstAt: string;
    lastAt: string;
    employeeName: string | null;
  }[];
  rangeFrom: string;
  rangeTo: string;
  invalidLineCount: number;
}

/** Import an attendance export from a terminal with no network — the LX50
 * writes "1_attlog.dat" to a USB stick from its download menu.
 *
 * The file is previewed before it commits. A file off a USB stick carries no
 * context: it could be last month's export, or another device's, and once rows
 * are in they are tedious to pick back out. So the first pass reports what the
 * file contains — date range, how many rows are new, and which enrollment
 * numbers belong to whom — and only then is there a button to write it. */
function ImportDialog({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function upload(chosen: File, dryRun: boolean) {
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.set("file", chosen);
    form.set("dryRun", String(dryRun));
    const res = await fetch("/api/factory/punch/import", { method: "POST", body: form });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "นำเข้าไฟล์ไม่สำเร็จ");
      setPreview(null);
      return;
    }
    if (dryRun) {
      setPreview(data);
    } else {
      setDone(`นำเข้าแล้ว ${data.inserted} รายการ${data.skipped ? ` (ข้าม ${data.skipped} รายการที่มีอยู่แล้ว)` : ""}`);
      setPreview(null);
      onImported();
    }
  }

  function choose(chosen: File | null) {
    setFile(chosen);
    setPreview(null);
    setDone(null);
    setError(null);
    if (chosen) void upload(chosen, true);
  }

  const dateLabel = (iso: string) =>
    new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "short" });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6">
      <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6">
        <h3 className="text-lg font-extrabold text-gray-800">นำเข้าไฟล์จากเครื่องสแกน</h3>
        <p className="mt-1 text-sm text-gray-500">
          สำหรับเครื่องที่ต่อเน็ตไม่ได้ (เช่น LX50) — เสียบ USB ที่ตัวเครื่อง เลือกเมนู download ข้อมูลการสแกน
          เครื่องจะเขียนไฟล์ <span className="font-mono text-xs">1_attlog.dat</span> ลงแฟลชไดรฟ์ แล้วเอาไฟล์นั้นมาอัปโหลดที่นี่
        </p>

        <input
          type="file"
          accept=".dat,.txt,.csv,text/plain"
          onChange={(e) => choose(e.target.files?.[0] ?? null)}
          className="mt-4 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />

        {busy && <p className="mt-3 text-sm text-gray-400">กำลังอ่านไฟล์...</p>}
        {error && (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">
            {error}
          </p>
        )}
        {done && (
          <p className="mt-3 rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm font-bold text-green-700">
            {done}
          </p>
        )}

        {preview && (
          <div className="mt-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="อ่านได้" value={String(preview.received)} />
              <Stat label="รายการใหม่" value={String(preview.inserted)} highlight />
              <Stat label="มีอยู่แล้ว" value={String(preview.skipped)} />
              <Stat label="รหัสที่ยังไม่รู้จัก" value={String(preview.unmapped.length)} />
            </div>

            <p className="mt-3 text-xs text-gray-500">
              ช่วงวันที่ในไฟล์: <span className="font-bold text-gray-700">{dateLabel(preview.rangeFrom)}</span> ถึง{" "}
              <span className="font-bold text-gray-700">{dateLabel(preview.rangeTo)}</span>
              {preview.invalidLineCount > 0 && ` · อ่านไม่ออก ${preview.invalidLineCount} บรรทัด (ข้ามไป)`}
            </p>

            <div className="mt-3 overflow-hidden rounded-xl border border-gray-200">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs font-bold uppercase text-gray-500">
                  <tr>
                    <th className="px-3 py-2">รหัสสแกน</th>
                    <th className="px-3 py-2">เป็นใคร</th>
                    <th className="px-3 py-2 text-center">จำนวน</th>
                    <th className="px-3 py-2">สแกนครั้งแรก - ครั้งล่าสุด</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.perScannerId.map((s) => (
                    <tr key={s.scannerUserId} className="border-t border-gray-100">
                      <td className="px-3 py-2 font-bold text-gray-800">{s.scannerUserId}</td>
                      <td className="px-3 py-2">
                        {s.employeeName ?? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                            ยังไม่รู้ว่าเป็นใคร
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center text-gray-600">{s.count}</td>
                      <td className="px-3 py-2 text-xs text-gray-500">
                        {dateLabel(s.firstAt)} - {dateLabel(s.lastAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {preview.unmapped.length > 0 && (
              <p className="mt-3 rounded-lg bg-amber-50 px-4 py-2 text-xs text-amber-800">
                รหัสที่ยังไม่รู้ว่าเป็นใครจะถูกเก็บไว้ ไม่ทิ้ง — หลังนำเข้าเสร็จจะมีกล่องให้เลือกชื่อพนักงาน
                แล้วการสแกนทั้งหมดของรหัสนั้นจะถูกผูกย้อนหลังให้เอง
              </p>
            )}
          </div>
        )}

        <div className="mt-5 flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 rounded-lg bg-gray-100 px-4 py-2 font-bold text-gray-600">
            ปิด
          </button>
          {preview && preview.inserted > 0 && (
            <button
              type="button"
              onClick={() => file && void upload(file, false)}
              disabled={busy}
              className="flex-1 rounded-lg bg-brand-600 px-4 py-2 font-bold text-white disabled:opacity-50"
            >
              {busy ? "กำลังนำเข้า..." : `นำเข้า ${preview.inserted} รายการ`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`rounded-xl p-3 ${highlight ? "bg-brand-50 ring-1 ring-brand-200" : "bg-gray-50"}`}>
      <p className="text-xs font-bold uppercase tracking-wide text-gray-400">{label}</p>
      <p className={`mt-0.5 text-xl font-extrabold ${highlight ? "text-brand-700" : "text-gray-800"}`}>{value}</p>
    </div>
  );
}
