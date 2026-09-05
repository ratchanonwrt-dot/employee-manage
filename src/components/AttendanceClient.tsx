"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

/** HR's view of one day: what the roster promised, next to what the tablets
 * actually recorded. Every row carries its own photographic evidence, which is
 * the whole point — "มา/สาย/ขาด" is only worth reading if you can click it and
 * see the person. */

type AttendanceState = "PRESENT" | "LATE" | "ABSENT" | "MISSING_OUT" | "EXEMPT" | "OFF";

interface PunchView {
  id: string;
  direction: "IN" | "OUT";
  at: string;
  hasSelfie: boolean;
  lateMinutes: number | null;
  earlyOutMinutes: number | null;
  source: "BRANCH_SELFIE" | "FINGERPRINT" | "MANUAL";
  note: string | null;
}

interface Row {
  employeeId: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  scheduled: boolean;
  shiftLength: "FULL_DAY" | "HALF_DAY";
  state: AttendanceState;
  firstInAt: string | null;
  lastOutAt: string | null;
  lateMinutes: number | null;
  punches: PunchView[];
}

interface BranchGroup {
  branchId: string;
  code: string;
  name: string;
  openTime: string;
  closeTime: string;
  rows: Row[];
}

interface DayResponse {
  date: string;
  branches: BranchGroup[];
  totals: Record<AttendanceState, number>;
  allBranches: { id: string; code: string; name: string }[];
}

interface DeviceRow {
  id: string;
  branchCode: string;
  branchName: string;
  label: string | null;
  /** The number the pairing OTP went to — the main clue for judging whether a
   * pending device really belongs to that shop. */
  pairedPhone: string | null;
  /** Readable handset, e.g. "iPhone · iOS 17 · Safari". */
  deviceLabel: string;
  /** Nothing approved at this branch yet, so there's nothing to compare to. */
  isFirstForBranch: boolean;
  /** A handset this branch has never had approved before. */
  unfamiliarDevice: boolean;
  /** Connecting from a network the branch's approved device doesn't use. */
  unfamiliarNetwork: boolean;
  isActive: boolean;
  approvedAt: string | null;
  approvedByName: string | null;
  pairedAt: string;
  lastSeenAt: string | null;
  lastSeenIp: string | null;
  punchCount: number;
}

/** 66812345678 (gateway form) -> 081-234-5678 for reading. */
function displayPhone(phone: string | null) {
  if (!phone) return "-";
  const local = phone.startsWith("66") ? `0${phone.slice(2)}` : phone;
  return local.length === 10 ? `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}` : local;
}

const STATE_STYLE: Record<AttendanceState, { label: string; className: string }> = {
  PRESENT: { label: "มา", className: "bg-green-100 text-green-800" },
  LATE: { label: "สาย", className: "bg-amber-100 text-amber-800" },
  ABSENT: { label: "ขาด", className: "bg-red-100 text-red-700" },
  MISSING_OUT: { label: "ไม่ได้สแกนออก", className: "bg-orange-100 text-orange-700" },
  EXEMPT: { label: "ไม่ต้องเช็คอิน", className: "bg-gray-100 text-gray-600" },
  OFF: { label: "นอกตาราง", className: "bg-blue-50 text-blue-700" },
};

const EMPLOYEE_TYPE_LABEL: Record<Row["employeeType"], string> = {
  ROTATING: "หมุนสาขา",
  FIXED: "ประจำสาขา",
  PART_TIME: "Part-time",
};

const VIA_LABEL: Record<"home" | "allowed" | "rotating", { label: string; className: string }> = {
  home: { label: "สาขาบ้าน", className: "bg-blue-50 text-blue-700" },
  allowed: { label: "เพิ่มด้วยมือ", className: "bg-violet-50 text-violet-700" },
  rotating: { label: "หมุนสาขาได้", className: "bg-emerald-50 text-emerald-700" },
};

const SOURCE_LABEL: Record<PunchView["source"], string> = {
  BRANCH_SELFIE: "ถ่ายรูปหน้าสาขา",
  FINGERPRINT: "สแกนลายนิ้วมือ",
  MANUAL: "HR บันทึกเอง",
};

/** Bangkok "today" — the server buckets punches by Bangkok date, so the date
 * box has to open on the same day the shops are having. */
function todayBangkok() {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function timeLabel(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("th-TH", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AttendanceClient({
  canEdit,
  canManageDevices,
  canGenerateAdjustments,
  canManageAllowedEmployees,
  canEditBranchLogins,
}: {
  canEdit: boolean;
  canManageDevices: boolean;
  canGenerateAdjustments: boolean;
  canManageAllowedEmployees: boolean;
  canEditBranchLogins: boolean;
}) {
  // A link from the "ยังไม่ตรวจสอบเมื่อวาน" alert carries ?tab=review&start=&end=
  // so this page lands directly on the review tab with yesterday preselected.
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<"day" | "review" | "devices" | "allowed" | "logins">(searchParams.get("tab") === "review" ? "review" : "day");
  const [date, setDate] = useState(todayBangkok());
  const [branchId, setBranchId] = useState("");
  const [data, setData] = useState<DayResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState<{ url: string; caption: string } | null>(null);
  const [addingFor, setAddingFor] = useState<{ row: Row; branch: BranchGroup } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ date });
    if (branchId) params.set("branchId", branchId);
    const res = await fetch(`/api/attendance?${params.toString()}`, { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "โหลดข้อมูลไม่สำเร็จ");
      setData(null);
    } else {
      setData(json);
      setError(null);
    }
    setLoading(false);
  }, [date, branchId]);

  useEffect(() => {
    if (tab === "day") void load();
  }, [tab, load]);

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">เวลาเข้า-ออกงาน (สาขา)</h1>
      <p className="mb-4 text-sm text-gray-500">
        พนักงานสาขาเช็คอินด้วยการถ่ายรูปสดที่หน้าร้าน — หน้านี้เทียบกับตารางเวรของวันนั้นให้อัตโนมัติ
      </p>

      <div className="mb-4 flex gap-2">
        <TabButton active={tab === "day"} onClick={() => setTab("day")}>
          รายวัน
        </TabButton>
        <TabButton active={tab === "review"} onClick={() => setTab("review")}>
          ตรวจก่อนปิดรอบ
        </TabButton>
        <TabButton active={tab === "devices"} onClick={() => setTab("devices")}>
          อุปกรณ์ที่จับคู่ไว้
        </TabButton>
        <TabButton active={tab === "allowed"} onClick={() => setTab("allowed")}>
          พนักงานที่เช็คอินได้
        </TabButton>
        <TabButton active={tab === "logins"} onClick={() => setTab("logins")}>
          ไอดีล็อกอินสาขา
        </TabButton>
      </div>

      {tab === "devices" ? (
        <DevicesPanel canManage={canManageDevices} />
      ) : tab === "review" ? (
        <ReviewPanel canGenerate={canGenerateAdjustments} initialStart={searchParams.get("start")} initialEnd={searchParams.get("end")} />
      ) : tab === "allowed" ? (
        <AllowedEmployeesPanel canManage={canManageAllowedEmployees} />
      ) : tab === "logins" ? (
        <BranchLoginsPanel canEdit={canEditBranchLogins} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <label className="text-sm font-bold text-gray-700">วันที่</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none"
            />
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none"
            >
              <option value="">ทุกสาขา</option>
              {data?.allBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} · {b.name}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">
              {error}
            </p>
          )}

          {data && <Totals totals={data.totals} />}

          {loading ? (
            <p className="text-gray-400">กำลังโหลด...</p>
          ) : (
            data?.branches.map((branch) => (
              <BranchTable
                key={branch.branchId}
                branch={branch}
                canEdit={canEdit}
                onZoom={setZoomed}
                onAdd={(row) => setAddingFor({ row, branch })}
                onChanged={load}
              />
            ))
          )}
        </>
      )}

      {zoomed && <SelfieLightbox url={zoomed.url} caption={zoomed.caption} onClose={() => setZoomed(null)} />}
      {addingFor && (
        <ManualPunchDialog
          date={date}
          row={addingFor.row}
          branch={addingFor.branch}
          onClose={() => setAddingFor(null)}
          onSaved={async () => {
            setAddingFor(null);
            await load();
          }}
        />
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        active
          ? "rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-white"
          : "rounded-full bg-white px-4 py-2 text-sm font-bold text-gray-600 ring-1 ring-gray-200"
      }
    >
      {children}
    </button>
  );
}

function Totals({ totals }: { totals: Record<AttendanceState, number> }) {
  const cells: { state: AttendanceState; label: string }[] = [
    { state: "PRESENT", label: "มา" },
    { state: "LATE", label: "สาย" },
    { state: "ABSENT", label: "ขาด" },
    { state: "MISSING_OUT", label: "ไม่ได้สแกนออก" },
    { state: "EXEMPT", label: "ไม่ต้องเช็คอิน" },
    { state: "OFF", label: "นอกตาราง" },
  ];
  return (
    <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
      {cells.map((c) => (
        <div key={c.state} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
          <p className="text-xs font-bold uppercase tracking-wide text-gray-400">{c.label}</p>
          <p className="mt-1 text-2xl font-extrabold text-gray-800">{totals[c.state]}</p>
        </div>
      ))}
    </div>
  );
}

function BranchTable({
  branch,
  canEdit,
  onZoom,
  onAdd,
  onChanged,
}: {
  branch: BranchGroup;
  canEdit: boolean;
  onZoom: (v: { url: string; caption: string }) => void;
  onAdd: (row: Row) => void;
  onChanged: () => Promise<void>;
}) {
  if (branch.rows.length === 0) return null;

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-extrabold text-gray-700">
        {branch.code} · {branch.name}
        <span className="ml-2 font-normal text-gray-400">
          ({branch.openTime} - {branch.closeTime})
        </span>
      </h2>

      <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">ชื่อ</th>
              <th className="px-4 py-3">สถานะ</th>
              <th className="px-4 py-3">เวลาสแกน (กดดูรูป)</th>
              {canEdit && <th className="px-4 py-3"></th>}
            </tr>
          </thead>
          <tbody>
            {branch.rows.map((row) => {
              const style = STATE_STYLE[row.state];
              return (
                <tr key={row.employeeId} className="border-t border-gray-100 align-top">
                  <td className="px-4 py-2">
                    <p className="font-bold text-gray-800">{row.name}</p>
                    <p className="text-xs text-gray-400">
                      {row.shiftLength === "HALF_DAY" ? "กะครึ่งวัน" : "เต็มวัน"}
                      {!row.scheduled && " · ไม่มีในตารางเวร"}
                    </p>
                  </td>
                  <td className="px-4 py-2">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${style.className}`}>
                      {style.label}
                    </span>
                    {row.lateMinutes ? (
                      <span className="ml-1 text-xs font-bold text-amber-700">{row.lateMinutes} นาที</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex flex-wrap gap-1">
                      {row.punches.map((p) => (
                        <PunchChip
                          key={p.id}
                          punch={p}
                          name={row.name}
                          canEdit={canEdit}
                          onZoom={onZoom}
                          onChanged={onChanged}
                        />
                      ))}
                      {row.punches.length === 0 && <span className="text-xs text-gray-300">ไม่มี</span>}
                    </div>
                  </td>
                  {canEdit && (
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onAdd(row)}
                        className="rounded-full bg-gray-100 px-2 py-1 text-xs font-bold text-gray-600"
                      >
                        เพิ่มเวลา
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PunchChip({
  punch,
  name,
  canEdit,
  onZoom,
  onChanged,
}: {
  punch: PunchView;
  name: string;
  canEdit: boolean;
  onZoom: (v: { url: string; caption: string }) => void;
  onChanged: () => Promise<void>;
}) {
  const caption = `${name} · ${punch.direction === "IN" ? "เข้างาน" : "เลิกงาน"} ${timeLabel(punch.at)} น. · ${SOURCE_LABEL[punch.source]}`;
  // The photo lives in a private store; this route streams it after checking
  // the viewer's permission. There is no direct blob URL to link to.
  const selfieSrc = `/api/attendance/selfie/${punch.id}`;

  async function remove() {
    if (!confirm(`ลบรายการนี้?\n${caption}`)) return;
    const res = await fetch(`/api/attendance/${punch.id}`, { method: "DELETE" });
    if (res.ok) await onChanged();
  }

  // The photo is never rendered inline — only its badge — so a day with dozens
  // of punches stays a quick "who came in when" scan instead of a wall of
  // loading thumbnails. Clicking fetches and shows the actual photo.
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        onClick={() => punch.hasSelfie && onZoom({ url: selfieSrc, caption })}
        title={caption}
        className={`flex h-7 items-center gap-1 rounded-full px-2 text-xs font-bold ${
          punch.direction === "IN" ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-600"
        } ${punch.hasSelfie ? "cursor-pointer hover:ring-1 hover:ring-gray-300" : "cursor-default"}`}
      >
        {punch.hasSelfie && <span aria-hidden>📷</span>}
        {punch.direction === "IN" ? "เข้า" : "ออก"} {timeLabel(punch.at)}
      </button>
      {canEdit && (
        <button
          type="button"
          onClick={() => void remove()}
          title="ลบรายการนี้"
          className="absolute -right-1 -top-1 hidden h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white group-hover:flex"
        >
          ×
        </button>
      )}
    </span>
  );
}

function SelfieLightbox({ url, caption, onClose }: { url: string; caption: string; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
      onClick={onClose}
      role="presentation"
    >
      <div className="max-w-md" onClick={(e) => e.stopPropagation()} role="presentation">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={caption} className="w-full rounded-2xl" />
        <p className="mt-3 text-center text-sm font-medium text-white">{caption}</p>
        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-lg bg-white px-4 py-2 text-sm font-bold text-gray-800"
        >
          ปิด
        </button>
      </div>
    </div>
  );
}

function ManualPunchDialog({
  date,
  row,
  branch,
  onClose,
  onSaved,
}: {
  date: string;
  row: Row;
  branch: BranchGroup;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [direction, setDirection] = useState<"IN" | "OUT">(row.firstInAt ? "OUT" : "IN");
  const [time, setTime] = useState(row.firstInAt ? branch.closeTime : branch.openTime);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employeeId: row.employeeId,
        branchId: branch.branchId,
        date,
        direction,
        time,
        note: note.trim() || undefined,
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    await onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6">
        <h3 className="text-lg font-extrabold text-gray-800">เพิ่มเวลาย้อนหลัง</h3>
        <p className="mt-1 text-sm text-gray-500">
          {row.name} · {branch.name} · {date}
        </p>
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          รายการนี้จะถูกบันทึกว่า &quot;HR บันทึกเอง&quot; และไม่มีรูปยืนยัน
        </p>

        <div className="mt-4 flex gap-2">
          {(["IN", "OUT"] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDirection(d)}
              className={
                direction === d
                  ? "flex-1 rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white"
                  : "flex-1 rounded-lg bg-gray-100 px-4 py-2 text-sm font-bold text-gray-600"
              }
            >
              {d === "IN" ? "เข้างาน" : "เลิกงาน"}
            </button>
          ))}
        </div>

        <label className="mt-4 block text-sm font-bold text-gray-700">เวลา</label>
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
        />

        <label className="mt-3 block text-sm font-bold text-gray-700">เหตุผล</label>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="เช่น เครื่องเสีย / ลืมสแกน"
          className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
        />

        {error && <p className="mt-3 text-sm font-bold text-red-600">{error}</p>}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg bg-gray-100 px-4 py-2 font-bold text-gray-600"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy}
            className="flex-1 rounded-lg bg-brand-600 px-4 py-2 font-bold text-white disabled:opacity-50"
          >
            {busy ? "กำลังบันทึก..." : "บันทึก"}
          </button>
        </div>
      </div>
    </div>
  );
}

function DevicesPanel({ canManage }: { canManage: boolean }) {
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/attendance/devices", { cache: "no-store" });
    const data = await res.json();
    if (res.ok) setDevices(data.devices);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(device: DeviceRow, action: "approve" | "revoke") {
    const what = `${device.branchCode} · ${device.branchName}${device.label ? ` · ${device.label}` : ""}`;
    const question =
      action === "approve"
        ? `อนุมัติให้เครื่องนี้เช็คอินแทนสาขา ${what} ได้?\n\nเครื่อง: ${device.deviceLabel}\nเบอร์ที่ใช้จับคู่: ${displayPhone(device.pairedPhone)}\nเชื่อมต่อจาก IP: ${device.lastSeenIp ?? "-"}${device.unfamiliarDevice ? "\n\n⚠ เป็นเครื่องรุ่นที่สาขานี้ไม่เคยใช้มาก่อน" : ""}${device.unfamiliarNetwork ? "\n⚠ เชื่อมต่อจากเครือข่ายที่ต่างจากเครื่องเดิมของสาขา" : ""}`
        : `ยกเลิกเครื่องนี้? (${what})\nเครื่องจะใช้เช็คอินไม่ได้ทันที แต่ข้อมูลที่บันทึกไว้แล้วยังอยู่ครบ`;
    if (!confirm(question)) return;
    await fetch("/api/attendance/devices", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: device.id, action }),
    });
    await load();
  }

  if (loading) return <p className="text-gray-400">กำลังโหลด...</p>;

  const pending = devices.filter((d) => d.isActive && !d.approvedAt);

  return (
    <>
      <p className="mb-3 text-sm text-gray-500">
        ใครก็ตามที่รู้รหัสสาขาสามารถขอจับคู่เครื่องได้ แต่เครื่องจะยังเช็คอินไม่ได้จนกว่าจะถูกอนุมัติที่หน้านี้ —
        ดูเบอร์ที่ใช้จับคู่ว่าเป็นเบอร์ของร้านจริงไหมก่อนกดอนุมัติ
      </p>

      {pending.length > 0 && (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-bold text-amber-800">
          มีเครื่องรออนุมัติ {pending.length} เครื่อง
        </p>
      )}

      <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">สาขา</th>
              <th className="px-4 py-3">เครื่อง</th>
              <th className="px-4 py-3">เบอร์ / เชื่อมต่อจาก</th>
              <th className="px-4 py-3">จับคู่เมื่อ</th>
              <th className="px-4 py-3">ใช้งานล่าสุด</th>
              <th className="px-4 py-3 text-center">เช็คอินไปแล้ว</th>
              <th className="px-4 py-3">สถานะ</th>
              {canManage && <th className="px-4 py-3"></th>}
            </tr>
          </thead>
          <tbody>
            {devices.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-gray-400">
                  ยังไม่มีเครื่องไหนจับคู่กับสาขา
                </td>
              </tr>
            ) : (
              devices.map((d) => {
                const isPending = d.isActive && !d.approvedAt;
                return (
                  <tr key={d.id} className={`border-t border-gray-100 ${isPending ? "bg-amber-50/60" : ""}`}>
                    <td className="px-4 py-2 font-bold text-gray-800">
                      {d.branchCode} · {d.branchName}
                    </td>
                    <td className="px-4 py-2">
                      <p className="text-gray-700">{d.deviceLabel}</p>
                      {d.label && <p className="text-xs text-gray-400">{d.label}</p>}
                      {d.unfamiliarDevice && (
                        <span className="mt-1 inline-block rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                          เครื่องรุ่นที่สาขานี้ไม่เคยใช้
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <p className="tabular-nums text-gray-600">{displayPhone(d.pairedPhone)}</p>
                      <p className="text-xs tabular-nums text-gray-400">{d.lastSeenIp ?? "-"}</p>
                      {d.unfamiliarNetwork && (
                        <span className="mt-1 inline-block rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                          เครือข่ายต่างจากเครื่องเดิม
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-gray-500">{new Date(d.pairedAt).toLocaleString("th-TH")}</td>
                    <td className="px-4 py-2 text-gray-500">
                      {d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString("th-TH") : "-"}
                    </td>
                    <td className="px-4 py-2 text-center text-gray-600">{d.punchCount}</td>
                    <td className="px-4 py-2">
                      {!d.isActive ? (
                        <span className="rounded-full bg-gray-200 px-2.5 py-1 text-xs font-bold text-gray-600">
                          ยกเลิกแล้ว
                        </span>
                      ) : isPending ? (
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
                          รออนุมัติ
                        </span>
                      ) : (
                        <>
                          <span className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-800">
                            ใช้งานอยู่
                          </span>
                          <span className="ml-1 text-[11px] text-gray-400">{d.approvedByName ? `โดย ${d.approvedByName}` : "อัตโนมัติ (ยืนยัน OTP)"}</span>
                        </>
                      )}
                    </td>
                    {canManage && (
                      <td className="whitespace-nowrap px-4 py-2 text-right">
                        {d.isActive && d.approvedAt ? (
                          <button
                            type="button"
                            onClick={() => void act(d, "revoke")}
                            className="rounded-full bg-gray-100 px-2 py-1 text-xs font-bold text-gray-600"
                          >
                            ยกเลิกเครื่อง
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void act(d, "approve")}
                            className="rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-white"
                          >
                            อนุมัติ
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

interface Finding {
  employeeId: string;
  name: string;
  date: string;
  branchId: string;
  branchName: string;
  kind: "ABSENT" | "LATE";
  lateMinutes: number | null;
  alreadyAdjusted: boolean;
}

/** The step between "we have the evidence" and "payroll deducts it".
 *
 * Nothing here deducts anything on its own: a manager ticks the rows they
 * accept and types the baht. That is the same rule the rest of the adjustment
 * ledger follows, and it matters most exactly here — a missing check-in has
 * plenty of innocent explanations, and an automatic deduction would turn a
 * guess into a payroll line nobody ever agreed to. */
function ReviewPanel({ canGenerate, initialStart, initialEnd }: { canGenerate: boolean; initialStart?: string | null; initialEnd?: string | null }) {
  const [start, setStart] = useState(() => initialStart || `${todayBangkok().slice(0, 8)}01`);
  const [end, setEnd] = useState(() => initialEnd || todayBangkok());
  const [findings, setFindings] = useState<Finding[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [bulkAmount, setBulkAmount] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const keyOf = (f: Finding) => `${f.employeeId}|${f.date}`;

  const load = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    setError(null);
    const res = await fetch(`/api/attendance/review?start=${start}&end=${end}`, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "โหลดข้อมูลไม่สำเร็จ");
      setFindings([]);
    } else {
      setFindings(data.findings);
      setSelected(new Set());
      setAmounts({});
    }
    setLoading(false);
  }, [start, end]);

  // Arriving here via the daily alert's link (dates already chosen) should
  // show the findings immediately, not make the reviewer click "ตรวจสอบ" too.
  useEffect(() => {
    if (initialStart && initialEnd) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const actionable = findings.filter((f) => !f.alreadyAdjusted);

  function toggle(f: Finding) {
    const key = keyOf(f);
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelected(next);
  }

  function applyBulk() {
    if (!bulkAmount) return;
    const next = { ...amounts };
    for (const f of actionable) {
      if (selected.has(keyOf(f))) next[keyOf(f)] = bulkAmount;
    }
    setAmounts(next);
  }

  async function submit() {
    const items = actionable
      .filter((f) => selected.has(keyOf(f)))
      .map((f) => ({
        employeeId: f.employeeId,
        date: f.date,
        type: f.kind === "ABSENT" ? ("ABSENCE" as const) : ("LATE" as const),
        amount: Number(amounts[keyOf(f)] ?? 0),
      }));

    if (items.length === 0) {
      setError("ยังไม่ได้เลือกรายการ");
      return;
    }
    if (items.some((i) => !Number.isFinite(i.amount) || i.amount < 0)) {
      setError("กรุณากรอกยอดหักให้ครบทุกรายการที่เลือก");
      return;
    }

    setError(null);
    const res = await fetch("/api/attendance/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "สร้างรายการไม่สำเร็จ");
      return;
    }
    setMessage(
      `สร้างรายการหักแล้ว ${data.created} รายการ${data.skipped ? ` (ข้าม ${data.skipped} รายการที่มีอยู่แล้ว)` : ""}`
    );
    await load();
  }

  return (
    <div>
      <p className="mb-4 text-sm text-gray-500">
        เทียบตารางเวรกับการเช็คอินจริงในช่วงที่เลือก แล้วเลือกว่ารายการไหนควรหักเงิน — ระบบไม่หักให้เอง
        เพราะการไม่เช็คอินมีหลายสาเหตุ (เครื่องเสีย ลืมสแกน เน็ตล่ม) ที่ต้องให้คนตัดสิน
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">ตั้งแต่</label>
        <input
          type="date"
          value={start}
          onChange={(e) => setStart(e.target.value)}
          className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none"
        />
        <label className="text-sm font-bold text-gray-700">ถึง</label>
        <input
          type="date"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
          className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white"
        >
          ตรวจสอบ
        </button>
      </div>

      {error && (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">
          {error}
        </p>
      )}
      {message && (
        <p className="mb-3 rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm font-bold text-green-700">
          {message}
        </p>
      )}

      {loading ? (
        <p className="text-gray-400">กำลังตรวจสอบ...</p>
      ) : findings.length === 0 ? (
        <p className="rounded-2xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500">
          ไม่พบรายการขาด/สายในช่วงที่เลือก (หรือยังไม่ได้กดตรวจสอบ)
        </p>
      ) : (
        <>
          {canGenerate && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-gray-100">
              <button
                type="button"
                onClick={() => setSelected(new Set(actionable.map(keyOf)))}
                className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600"
              >
                เลือกทั้งหมด
              </button>
              <button
                type="button"
                onClick={() => setSelected(new Set())}
                className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600"
              >
                ล้างการเลือก
              </button>
              <span className="ml-2 text-xs text-gray-500">ตั้งยอดหักให้รายการที่เลือก</span>
              <input
                type="number"
                min={0}
                value={bulkAmount}
                onChange={(e) => setBulkAmount(e.target.value)}
                placeholder="บาท"
                className="w-24 rounded-lg border border-gray-300 px-2 py-1 text-sm"
              />
              <button
                type="button"
                onClick={applyBulk}
                className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600"
              >
                ใส่ให้ทั้งหมด
              </button>
              <button
                type="button"
                onClick={() => void submit()}
                className="ml-auto rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white"
              >
                สร้างรายการหัก ({selected.size})
              </button>
            </div>
          )}

          <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                <tr>
                  {canGenerate && <th className="px-4 py-3"></th>}
                  <th className="px-4 py-3">วันที่</th>
                  <th className="px-4 py-3">ชื่อ</th>
                  <th className="px-4 py-3">สาขา</th>
                  <th className="px-4 py-3">พบว่า</th>
                  {canGenerate && <th className="px-4 py-3">ยอดหัก (บาท)</th>}
                </tr>
              </thead>
              <tbody>
                {findings.map((f) => {
                  const key = keyOf(f);
                  return (
                    <tr key={key} className="border-t border-gray-100">
                      {canGenerate && (
                        <td className="px-4 py-2">
                          <input
                            type="checkbox"
                            disabled={f.alreadyAdjusted}
                            checked={selected.has(key)}
                            onChange={() => toggle(f)}
                          />
                        </td>
                      )}
                      <td className="px-4 py-2 tabular-nums text-gray-600">{f.date}</td>
                      <td className="px-4 py-2 font-bold text-gray-800">{f.name}</td>
                      <td className="px-4 py-2 text-gray-500">{f.branchName}</td>
                      <td className="px-4 py-2">
                        {f.kind === "ABSENT" ? (
                          <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-700">
                            ไม่มีการเช็คอิน
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
                            สาย {f.lateMinutes} นาที
                          </span>
                        )}
                        {f.alreadyAdjusted && <span className="ml-2 text-xs text-gray-400">มีรายการหักอยู่แล้ว</span>}
                      </td>
                      {canGenerate && (
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            disabled={f.alreadyAdjusted || !selected.has(key)}
                            value={amounts[key] ?? ""}
                            onChange={(e) => setAmounts({ ...amounts, [key]: e.target.value })}
                            className="w-24 rounded-lg border border-gray-300 px-2 py-1 text-sm disabled:bg-gray-50"
                          />
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

interface AllowedEmployee {
  employeeId: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  allowedBranchIds: string[];
  via: ("home" | "allowed" | "rotating")[];
}

interface PickableEmployee {
  employeeId: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  allowedBranchIds: string[];
}

/** The tablet's fallback list ("ไม่พบชื่อของคุณ?") already reveals who else
 * counts as eligible at a branch — this is that same rule, surfaced as a
 * settings page instead of something staff have to go dig for on the floor.
 *
 * Adding someone here is permanent, not a one-day override: it appends the
 * branch to the employee's own "สาขาที่ไปได้เพิ่มเติม" list via the same PATCH
 * every other employee edit uses, so it shows up in their ordinary edit
 * history — no separate audit trail to build or check. */
function AllowedEmployeesPanel({ canManage }: { canManage: boolean }) {
  const [branches, setBranches] = useState<{ id: string; code: string; name: string; canRotate: boolean }[]>([]);
  const [branchId, setBranchId] = useState("");
  const [eligible, setEligible] = useState<AllowedEmployee[]>([]);
  const [pickable, setPickable] = useState<PickableEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [addValue, setAddValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (branchId) params.set("branchId", branchId);
    const res = await fetch(`/api/attendance/allowed-employees?${params.toString()}`, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "โหลดข้อมูลไม่สำเร็จ");
    } else {
      setBranches(data.branches);
      setEligible(data.eligible);
      setPickable(data.pickable);
    }
    setLoading(false);
  }, [branchId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function patchAllowedBranches(employeeId: string, nextAllowedBranchIds: string[]) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/staff/${employeeId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowedBranchIds: nextAllowedBranchIds }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setAddValue("");
    await load();
  }

  function addSelected() {
    const emp = pickable.find((p) => p.employeeId === addValue);
    if (!emp || !branchId) return;
    void patchAllowedBranches(emp.employeeId, [...emp.allowedBranchIds, branchId]);
  }

  function removeManual(emp: AllowedEmployee) {
    if (!branchId) return;
    if (!confirm(`เอา ${emp.name} ออกจากรายชื่อที่เพิ่มด้วยมือของสาขานี้?`)) return;
    void patchAllowedBranches(
      emp.employeeId,
      emp.allowedBranchIds.filter((id) => id !== branchId)
    );
  }

  return (
    <div>
      <p className="mb-4 text-sm text-gray-500">
        รายชื่อพนักงานทั้งหมดที่เช็คอินที่สาขานี้ได้ — เพราะเป็นสาขาบ้าน เพราะหมุนสาขาได้ หรือเพราะถูกเพิ่มด้วยมือ
        เผื่อกรณีย้ายสาขาไปมาหรือพนักงานใหม่ที่ตารางเวรยังไม่นิ่ง
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold text-gray-700">สาขา</label>
        <select
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
          className="rounded-lg border-2 border-brand-200 px-3 py-2 text-sm font-bold text-gray-800 focus:border-brand-500 focus:outline-none"
        >
          <option value="">— เลือกสาขา —</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.code} · {b.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">
          {error}
        </p>
      )}

      {!branchId ? (
        <p className="rounded-2xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500">
          เลือกสาขาเพื่อดูรายชื่อพนักงานที่เช็คอินได้
        </p>
      ) : loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">ชื่อ</th>
                  <th className="px-4 py-3">ประเภท</th>
                  <th className="px-4 py-3">เข้าได้เพราะ</th>
                  {canManage && <th className="px-4 py-3"></th>}
                </tr>
              </thead>
              <tbody>
                {eligible.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 4 : 3} className="px-4 py-6 text-center text-gray-400">
                      ยังไม่มีพนักงานที่เช็คอินสาขานี้ได้
                    </td>
                  </tr>
                ) : (
                  eligible.map((e) => (
                    <tr key={e.employeeId} className="border-t border-gray-100">
                      <td className="px-4 py-2 font-bold text-gray-800">{e.name}</td>
                      <td className="px-4 py-2 text-gray-500">{EMPLOYEE_TYPE_LABEL[e.employeeType]}</td>
                      <td className="px-4 py-2">
                        <div className="flex flex-wrap gap-1">
                          {e.via.map((v) => (
                            <span
                              key={v}
                              className={`rounded-full px-2.5 py-1 text-xs font-bold ${VIA_LABEL[v].className}`}
                            >
                              {VIA_LABEL[v].label}
                            </span>
                          ))}
                        </div>
                      </td>
                      {canManage && (
                        <td className="px-4 py-2 text-right">
                          {e.via.includes("allowed") && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => removeManual(e)}
                              className="rounded-full bg-gray-100 px-2 py-1 text-xs font-bold text-gray-600 disabled:opacity-50"
                            >
                              เอาออก
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {canManage && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-gray-100">
              <span className="text-sm font-bold text-gray-700">เพิ่มพนักงานเข้าสาขานี้ด้วยมือ</span>
              <select
                value={addValue}
                onChange={(e) => setAddValue(e.target.value)}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
              >
                <option value="">— เลือกพนักงาน —</option>
                {pickable.map((p) => (
                  <option key={p.employeeId} value={p.employeeId}>
                    {p.name} ({EMPLOYEE_TYPE_LABEL[p.employeeType]})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!addValue || busy}
                onClick={addSelected}
                className="rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-white disabled:opacity-50"
              >
                เพิ่ม
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface BranchLoginRow {
  id: string;
  code: string;
  name: string;
  checkInLoginId: string | null;
  phone: string | null;
}

/** A branch's checkInLoginId only ever gets typed on the tablet, so a wrong
 * one on the wrong branch is invisible until someone happens to pair a
 * device and lands in the wrong place — the exact incident this list exists
 * to catch before it happens: every branch's login side by side, sorted so a
 * duplicate or an out-of-sequence one stands out. */
function BranchLoginsPanel({ canEdit }: { canEdit: boolean }) {
  const [branches, setBranches] = useState<BranchLoginRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<"name" | "login">("login");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch("/api/branches", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "โหลดข้อมูลไม่สำเร็จ");
    } else {
      setBranches(data.branches);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sorted = [...branches].sort((a, b) => {
    if (sortBy === "name") return a.name.localeCompare(b.name, "th");
    // Logins are "lamunn.saimai.grab.NN@gmail.com" — sorting the raw string
    // still groups them in numeric-ish order and puts any blank ones last.
    if (!a.checkInLoginId) return 1;
    if (!b.checkInLoginId) return -1;
    return a.checkInLoginId.localeCompare(b.checkInLoginId);
  });

  function startEdit(b: BranchLoginRow) {
    setEditingId(b.id);
    setEditValue(b.checkInLoginId ?? "");
  }

  async function save(b: BranchLoginRow) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/branches/${b.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checkInLoginId: editValue.trim() || null }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    setEditingId(null);
    await load();
  }

  return (
    <div>
      <p className="mb-4 text-sm text-gray-500">
        ไอดีล็อกอิน IMS/POS ของทุกสาขาในที่เดียว — พนักงานจับคู่เครื่องเช็คอินด้วยไอดีนี้ ถ้าไอดีสาขาไหนตรงกับของสาขาอื่นโดยไม่ได้ตั้งใจ
        เครื่องจะจับคู่ผิดสาขาทันทีโดยไม่มีอะไรเตือน — เรียงตามไอดีเพื่อให้เห็นรายการที่ซ้ำหรือไม่ตรงลำดับง่ายขึ้น
      </p>

      <div className="mb-3 flex gap-2">
        <button
          type="button"
          onClick={() => setSortBy("login")}
          className={`rounded-full px-3 py-1 text-xs font-bold ${sortBy === "login" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600"}`}
        >
          เรียงตามไอดี
        </button>
        <button
          type="button"
          onClick={() => setSortBy("name")}
          className={`rounded-full px-3 py-1 text-xs font-bold ${sortBy === "name" ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600"}`}
        >
          เรียงตามชื่อสาขา
        </button>
      </div>

      {error && (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600">{error}</p>
      )}

      {loading ? (
        <p className="text-gray-400">กำลังโหลด...</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">รหัสสาขา</th>
                <th className="px-4 py-3">ชื่อสาขา</th>
                <th className="px-4 py-3">ไอดีล็อกอิน (IMS/POS)</th>
                {canEdit && <th className="px-4 py-3"></th>}
              </tr>
            </thead>
            <tbody>
              {sorted.map((b) => (
                <tr key={b.id} className="border-t border-gray-100">
                  <td className="px-4 py-2 font-mono font-bold text-brand-700">{b.code}</td>
                  <td className="px-4 py-2 font-bold text-gray-800">{b.name}</td>
                  <td className="px-4 py-2">
                    {editingId === b.id ? (
                      <input
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        className="w-64 rounded border border-gray-300 px-2 py-1 text-sm"
                      />
                    ) : b.checkInLoginId ? (
                      <span className="text-gray-700">{b.checkInLoginId}</span>
                    ) : (
                      <span className="font-bold text-amber-600" title="ยังไม่มีไอดีล็อกอิน ใช้รหัสสาขาแทนได้">
                        ยังไม่มีไอดีล็อกอิน
                      </span>
                    )}
                  </td>
                  {canEdit && (
                    <td className="whitespace-nowrap px-4 py-2 text-right">
                      {editingId === b.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void save(b)}
                            disabled={busy}
                            className="rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-white disabled:opacity-50"
                          >
                            {busy ? "..." : "บันทึก"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="ml-1 rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600"
                          >
                            ยกเลิก
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEdit(b)}
                          className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600"
                        >
                          แก้ไข
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
