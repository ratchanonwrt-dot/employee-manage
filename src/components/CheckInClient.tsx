"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import clsx from "clsx";

/** The whole shop-floor experience: pair once with an OTP to the shop's phone,
 * then a name grid where each person takes a live selfie to punch in or out.
 *
 * The camera is opened with getUserMedia and captured to a canvas — there is no
 * <input type="file"> anywhere in this file, on purpose. A file input on a phone
 * offers the photo gallery, which is exactly the "ส่งรูปเก่า" hole this system
 * is meant to close. (The server independently refuses a punch with no image;
 * this is the half that stops it being easy.) */

type Direction = "IN" | "OUT";

type AttendanceState = "PRESENT" | "LATE" | "ABSENT" | "MISSING_OUT" | "OFF";

interface StaffCard {
  employeeId: string;
  name: string;
  employeeType: "ROTATING" | "FIXED" | "PART_TIME";
  scheduled: boolean;
  shiftLength: "FULL_DAY" | "HALF_DAY";
  state: AttendanceState;
  firstInAt: string | null;
  lastOutAt: string | null;
  lateMinutes: number | null;
}

interface RosterResponse {
  branch: { code: string; name: string; openTime: string; closeTime: string };
  workDate: string;
  serverTime: string;
  staff: StaffCard[];
  others: { employeeId: string; name: string; employeeType: string }[];
}

interface Props {
  initialBranch: { code: string; name: string } | null;
  /** Paired, but HR hasn't approved this device yet. */
  initialPending: boolean;
  /** How pairing is proved right now — see src/lib/checkInAuth.ts. */
  authMode: "password" | "otp";
}

/** Longest edge of the stored selfie. Big enough for HR to recognise a face,
 * small enough that a shop on 4G doesn't time out mid-punch. */
const SELFIE_MAX_EDGE = 720;
const SELFIE_QUALITY = 0.72;

function timeLabel(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("th-TH", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const STATE_STYLE: Record<AttendanceState, { label: string; className: string }> = {
  PRESENT: { label: "เข้างานแล้ว", className: "bg-green-100 text-green-700" },
  LATE: { label: "สาย", className: "bg-amber-100 text-amber-800" },
  ABSENT: { label: "ยังไม่เข้างาน", className: "bg-gray-100 text-gray-600" },
  MISSING_OUT: { label: "ยังไม่สแกนออก", className: "bg-orange-100 text-orange-700" },
  OFF: { label: "ไม่มีในตารางวันนี้", className: "bg-blue-50 text-blue-700" },
};

export default function CheckInClient({ initialBranch, initialPending, authMode }: Props) {
  const [branch, setBranch] = useState(initialBranch);
  const [pending, setPending] = useState(initialPending);
  const [roster, setRoster] = useState<RosterResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(initialBranch));
  const [error, setError] = useState<string | null>(null);
  const [showOthers, setShowOthers] = useState(false);

  const loadRoster = useCallback(async () => {
    const res = await fetch("/api/checkin/roster", { cache: "no-store" });
    if (res.status === 401) {
      setBranch(null);
      setPending(false);
      setRoster(null);
      setLoading(false);
      return;
    }
    const data = await res.json();
    if (res.status === 403 && data.pendingApproval) {
      // Keep the cookie and keep polling: the moment HR approves, the next
      // poll turns this into a working tablet with nobody touching it.
      setPending(true);
      setRoster(null);
      setError(null);
      setLoading(false);
      return;
    }
    if (!res.ok) {
      setError(data.error ?? "โหลดข้อมูลไม่สำเร็จ");
      setLoading(false);
      return;
    }
    setPending(false);
    setRoster(data);
    setError(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!branch) return;
    void loadRoster();
    // Two tablets, or two people on one tablet, should not see stale state —
    // and a shop that leaves this page open all day needs the roster to roll
    // over to the new work date on its own. While waiting for approval the
    // same poll is what picks the approval up, so check more eagerly then.
    const timer = setInterval(() => void loadRoster(), pending ? 15_000 : 60_000);
    return () => clearInterval(timer);
  }, [branch, pending, loadRoster]);

  if (!branch) {
    return (
      <PairScreen
        authMode={authMode}
        onPaired={(b) => {
          setBranch(b);
          setPending(true);
        }}
      />
    );
  }

  if (pending) return <PendingApprovalScreen branchName={branch.name} />;

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-24 pt-6">
      <Header branch={roster?.branch ?? { ...branch, openTime: "", closeTime: "" }} serverTime={roster?.serverTime} />

      {error && <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {loading && <p className="text-sm text-gray-500">กำลังโหลด...</p>}

      {roster && (
        <>
          <StaffGrid staff={roster.staff} onDone={loadRoster} />

          {roster.others.length > 0 && (
            <section className="mt-8">
              <button
                type="button"
                onClick={() => setShowOthers((v) => !v)}
                className="w-full rounded-xl border border-dashed border-gray-300 px-4 py-3 text-sm font-medium text-gray-600"
              >
                {showOthers ? "ซ่อนรายชื่ออื่น" : "ไม่พบชื่อของคุณ? กดที่นี่"}
              </button>

              {showOthers && (
                <>
                  <p className="mt-3 text-xs text-gray-500">
                    รายชื่อนี้ไม่ได้อยู่ในตารางเวรของวันนี้ — เช็คอินได้ตามปกติ แต่ระบบจะแจ้ง HR ให้ตรวจสอบ
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {roster.others.map((o) => (
                      <StaffTile
                        key={o.employeeId}
                        card={{
                          employeeId: o.employeeId,
                          name: o.name,
                          employeeType: o.employeeType as StaffCard["employeeType"],
                          scheduled: false,
                          shiftLength: "FULL_DAY",
                          state: "OFF",
                          firstInAt: null,
                          lastOutAt: null,
                          lateMinutes: null,
                        }}
                        onDone={loadRoster}
                      />
                    ))}
                  </div>
                </>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}

/** Shown between pairing and HR's approval. The page keeps polling behind this,
 * so nobody has to reload or re-pair once the approval lands. */
function PendingApprovalScreen({ branchName }: { branchName: string }) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6 text-center">
      <p className="text-5xl">⏳</p>
      <h1 className="mt-4 text-xl font-bold text-gray-900">รอ HR อนุมัติเครื่องนี้</h1>
      <p className="mt-2 text-sm text-gray-500">
        จับคู่กับสาขา <span className="font-semibold text-gray-800">{branchName}</span> เรียบร้อยแล้ว
        แต่ต้องให้ HR กดอนุมัติก่อนถึงจะเช็คอินได้
      </p>
      <p className="mt-4 rounded-xl bg-white p-4 text-sm text-gray-600 shadow-sm">
        แจ้ง HR ให้เข้าหน้า <span className="font-semibold">เวลาเข้า-ออกงาน → อุปกรณ์ที่จับคู่ไว้</span> แล้วกดอนุมัติ
        <br />
        <span className="text-xs text-gray-400">ไม่ต้องปิดหน้านี้ ระบบจะเข้าใช้งานให้เองเมื่ออนุมัติแล้ว</span>
      </p>
    </main>
  );
}

function Header({
  branch,
  serverTime,
}: {
  branch: { code: string; name: string; openTime: string; closeTime: string };
  serverTime?: string;
}) {
  // Shown from the server's clock, not the tablet's — the tablet's clock is
  // the one thing staff can change, and a wrong time on screen would make a
  // correct "สาย" look like a bug.
  const [now, setNow] = useState<Date | null>(null);
  const offsetRef = useRef(0);

  useEffect(() => {
    if (serverTime) offsetRef.current = new Date(serverTime).getTime() - Date.now();
  }, [serverTime]);

  useEffect(() => {
    const tick = () => setNow(new Date(Date.now() + offsetRef.current));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <header className="mb-6">
      <p className="text-sm text-gray-500">สาขา {branch.code}</p>
      <h1 className="text-2xl font-bold text-gray-900">{branch.name}</h1>
      <p className="mt-1 text-4xl font-bold tabular-nums text-brand-600">
        {now
          ? now.toLocaleTimeString("th-TH", {
              timeZone: "Asia/Bangkok",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })
          : "--:--:--"}
      </p>
      {branch.openTime && (
        <p className="text-xs text-gray-500">
          เวลาร้าน {branch.openTime} - {branch.closeTime} น.
        </p>
      )}
    </header>
  );
}

function StaffGrid({ staff, onDone }: { staff: StaffCard[]; onDone: () => Promise<void> }) {
  if (staff.length === 0) {
    return (
      <p className="rounded-xl bg-white p-6 text-center text-sm text-gray-500 shadow-sm">
        วันนี้ไม่มีพนักงานในตารางเวรของสาขานี้
      </p>
    );
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {staff.map((card) => (
        <StaffTile key={card.employeeId} card={card} onDone={onDone} />
      ))}
    </div>
  );
}

function StaffTile({ card, onDone }: { card: StaffCard; onDone: () => Promise<void> }) {
  const [capturing, setCapturing] = useState<Direction | null>(null);
  const style = STATE_STYLE[card.state];
  const hasIn = Boolean(card.firstInAt);
  const hasOut = Boolean(card.lastOutAt);

  return (
    <>
      <div className="rounded-xl bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-lg font-semibold text-gray-900">{card.name}</p>
            <p className="text-xs text-gray-500">
              {card.shiftLength === "HALF_DAY" ? "กะครึ่งวัน" : "เต็มวัน"}
              {card.lateMinutes ? ` · สาย ${card.lateMinutes} นาที` : ""}
            </p>
          </div>
          <span className={clsx("rounded-full px-2 py-1 text-[11px] font-medium", style.className)}>{style.label}</span>
        </div>

        <div className="mt-2 flex gap-4 text-xs text-gray-600">
          <span>เข้า {timeLabel(card.firstInAt)}</span>
          <span>ออก {timeLabel(card.lastOutAt)}</span>
        </div>

        <div className="mt-3 flex gap-2">
          {!hasIn && (
            <ActionButton onClick={() => setCapturing("IN")} tone="primary">
              เข้างาน
            </ActionButton>
          )}
          {hasIn && !hasOut && (
            <ActionButton onClick={() => setCapturing("OUT")} tone="primary">
              เลิกงาน
            </ActionButton>
          )}
          {hasIn && hasOut && (
            <>
              <ActionButton onClick={() => setCapturing("IN")} tone="ghost">
                เข้างานอีกครั้ง
              </ActionButton>
              <ActionButton onClick={() => setCapturing("OUT")} tone="ghost">
                เลิกงานอีกครั้ง
              </ActionButton>
            </>
          )}
        </div>
      </div>

      {capturing && (
        <CameraSheet
          employeeId={card.employeeId}
          name={card.name}
          direction={capturing}
          onClose={() => setCapturing(null)}
          onDone={async () => {
            setCapturing(null);
            await onDone();
          }}
        />
      )}
    </>
  );
}

function ActionButton({
  children,
  onClick,
  tone,
}: {
  children: React.ReactNode;
  onClick: () => void;
  tone: "primary" | "ghost";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        "flex-1 rounded-lg px-4 py-3 text-sm font-semibold",
        tone === "primary" ? "bg-brand-600 text-white" : "border border-gray-300 text-gray-700"
      )}
    >
      {children}
    </button>
  );
}

function CameraSheet({
  employeeId,
  name,
  direction,
  onClose,
  onDone,
}: {
  employeeId: string;
  name: string;
  direction: Direction;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ timeLabel: string; lateMinutes: number | null } | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setReady(true);
      } catch {
        setError("เปิดกล้องไม่ได้ กรุณาอนุญาตให้เว็บใช้กล้อง แล้วลองใหม่");
      }
    }

    void start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  async function capture() {
    const video = videoRef.current;
    if (!video || busy) return;
    setBusy(true);
    setError(null);

    const scale = Math.min(1, SELFIE_MAX_EDGE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setError("ถ่ายรูปไม่สำเร็จ กรุณาลองใหม่");
      setBusy(false);
      return;
    }
    // Drawn un-mirrored even though the preview is mirrored: the preview is
    // mirrored so it feels like a mirror, but the stored evidence should look
    // like the person, not like their reflection.
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", SELFIE_QUALITY)
    );
    if (!blob) {
      setError("ถ่ายรูปไม่สำเร็จ กรุณาลองใหม่");
      setBusy(false);
      return;
    }

    const form = new FormData();
    form.set("employeeId", employeeId);
    form.set("direction", direction);
    form.set("selfie", blob, "selfie.jpg");

    try {
      const res = await fetch("/api/checkin/punch", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "บันทึกไม่สำเร็จ");
        setBusy(false);
        return;
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setResult({ timeLabel: data.timeLabel, lateMinutes: data.lateMinutes ?? null });
    } catch {
      setError("เชื่อมต่อไม่ได้ กรุณาลองใหม่");
      setBusy(false);
    }
  }

  const actionLabel = direction === "IN" ? "เข้างาน" : "เลิกงาน";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90 p-4">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
        <p className="mb-3 text-center text-lg font-semibold text-white">
          {actionLabel} · {name}
        </p>

        {result ? (
          <div className="rounded-2xl bg-white p-8 text-center">
            <p className="text-5xl">✅</p>
            <p className="mt-3 text-xl font-bold text-gray-900">บันทึก{actionLabel}แล้ว</p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-brand-600">{result.timeLabel} น.</p>
            {result.lateMinutes ? (
              <p className="mt-2 text-sm font-medium text-amber-700">สาย {result.lateMinutes} นาที</p>
            ) : null}
            <button
              type="button"
              onClick={() => void onDone()}
              className="mt-6 w-full rounded-lg bg-brand-600 px-4 py-3 font-semibold text-white"
            >
              เสร็จสิ้น
            </button>
          </div>
        ) : (
          <>
            <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl bg-black">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="h-full w-full -scale-x-100 object-cover"
              />
            </div>

            {error && <p className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

            <button
              type="button"
              onClick={() => void capture()}
              disabled={!ready || busy}
              className="mt-4 w-full rounded-xl bg-brand-600 px-4 py-4 text-lg font-bold text-white disabled:opacity-50"
            >
              {busy ? "กำลังบันทึก..." : `ถ่ายรูปและบันทึก${actionLabel}`}
            </button>
            <button type="button" onClick={onClose} className="mt-2 w-full px-4 py-3 text-sm text-gray-300">
              ยกเลิก
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function PairScreen({
  authMode,
  onPaired,
}: {
  authMode: "password" | "otp";
  onPaired: (branch: { code: string; name: string }) => void;
}) {
  if (authMode === "password") return <PasswordPairScreen onPaired={onPaired} />;
  return <OtpPairScreen onPaired={onPaired} />;
}

/** Branch login + the shared password. Whatever this proves, the device it
 * creates still can't do anything until HR approves it. */
function PasswordPairScreen({ onPaired }: { onPaired: (branch: { code: string; name: string }) => void }) {
  const [branchCode, setBranchCode] = useState("");
  const [password, setPassword] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/checkin/pair/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ branchCode: branchCode.trim(), password, label: label.trim() || undefined }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "เข้าสู่ระบบไม่สำเร็จ");
      return;
    }
    onPaired({ code: data.branch.code, name: data.branch.name });
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6">
      <h1 className="text-2xl font-bold text-gray-900">เช็คอินพนักงาน</h1>
      <p className="mt-1 text-sm text-gray-500">เข้าสู่ระบบด้วยไอดีประจำสาขา เพื่อจับคู่เครื่องนี้ (ทำครั้งเดียว)</p>

      <div className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
        <label className="text-sm font-medium text-gray-700">ไอดีประจำสาขา</label>
        <input
          value={branchCode}
          onChange={(e) => setBranchCode(e.target.value)}
          autoFocus
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="email"
          className="mt-2 w-full rounded-lg border border-gray-300 px-4 py-3 text-center text-base"
          placeholder="lamunn.saimai.grab.xx@gmail.com"
        />
        <p className="mt-1 text-xs text-gray-400">ไอดีเดียวกับที่ใช้ล็อกอิน IMS ของสาขา</p>

        <label className="mt-4 block text-sm font-medium text-gray-700">รหัสผ่าน</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && branchCode.trim() && password && void submit()}
          className="mt-2 w-full rounded-lg border border-gray-300 px-4 py-3 text-center text-lg"
          placeholder="••••••••"
        />

        <label className="mt-4 block text-sm font-medium text-gray-700">ชื่อเครื่อง (ไม่บังคับ)</label>
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          className="mt-2 w-full rounded-lg border border-gray-300 px-4 py-2"
          placeholder="เช่น iPad หน้าเคาน์เตอร์"
        />

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        <button
          type="button"
          onClick={() => void submit()}
          disabled={busy || !branchCode.trim() || !password}
          className="mt-5 w-full rounded-lg bg-brand-600 px-4 py-3 font-semibold text-white disabled:opacity-50"
        >
          {busy ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ"}
        </button>
        <p className="mt-3 text-xs text-gray-400">
          หลังเข้าสู่ระบบแล้ว HR ต้องกดอนุมัติเครื่องนี้อีกครั้งก่อนถึงจะเช็คอินได้
        </p>
      </div>
    </main>
  );
}

function OtpPairScreen({ onPaired }: { onPaired: (branch: { code: string; name: string }) => void }) {
  const [step, setStep] = useState<"code" | "otp">("code");
  const [branchCode, setBranchCode] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [label, setLabel] = useState("");
  const [info, setInfo] = useState<{ branchName: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function requestOtp() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/checkin/pair/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ branchCode: branchCode.trim(), phone: phone.trim() }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "ส่งรหัสไม่สำเร็จ");
      return;
    }
    setInfo({ branchName: data.branchName });
    setStep("otp");
  }

  async function verify() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/checkin/pair/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        branchCode: branchCode.trim(),
        phone: phone.trim(),
        code: code.trim(),
        label: label.trim() || undefined,
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "ยืนยันรหัสไม่สำเร็จ");
      return;
    }
    onPaired({ code: data.branch.code, name: data.branch.name });
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6">
      <h1 className="text-2xl font-bold text-gray-900">เช็คอินพนักงาน</h1>
      <p className="mt-1 text-sm text-gray-500">
        {step === "code"
          ? "กรอกไอดีประจำสาขาและเบอร์รับ OTP เพื่อจับคู่เครื่องนี้กับสาขา (ทำครั้งเดียว)"
          : `ส่งรหัส 6 หลักไปที่ ${phone}`}
      </p>

      <div className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
        {step === "code" ? (
          <>
            <label className="text-sm font-medium text-gray-700">ไอดีประจำสาขา</label>
            <input
              value={branchCode}
              onChange={(e) => setBranchCode(e.target.value)}
              autoFocus
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              inputMode="email"
              className="mt-2 w-full rounded-lg border border-gray-300 px-4 py-3 text-center text-base"
              placeholder="lamunn.saimai.grab.xx@gmail.com"
            />
            <p className="mt-1 text-xs text-gray-400">
              ไอดีเดียวกับที่ใช้ล็อกอิน IMS ของสาขา — หรือจะพิมพ์รหัสสาขาสั้นๆ อย่าง PARAGON ก็ได้
            </p>
            <label className="mt-4 block text-sm font-medium text-gray-700">เบอร์มือถือที่จะรับ OTP</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              maxLength={12}
              className="mt-2 w-full rounded-lg border border-gray-300 px-4 py-3 text-center text-xl tracking-wider"
              placeholder="08xxxxxxxx"
            />
            <label className="mt-4 block text-sm font-medium text-gray-700">ชื่อเครื่อง (ไม่บังคับ)</label>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="mt-2 w-full rounded-lg border border-gray-300 px-4 py-2"
              placeholder="เช่น iPad หน้าเคาน์เตอร์"
            />
            {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
            <button
              type="button"
              onClick={() => void requestOtp()}
              disabled={busy || !branchCode.trim() || phone.replace(/\D/g, "").length < 9}
              className="mt-5 w-full rounded-lg bg-brand-600 px-4 py-3 font-semibold text-white disabled:opacity-50"
            >
              {busy ? "กำลังส่งรหัส..." : "ส่งรหัส OTP"}
            </button>
            <p className="mt-3 text-xs text-gray-400">
              หลังยืนยัน OTP แล้ว HR ต้องกดอนุมัติเครื่องนี้อีกครั้งก่อนถึงจะเช็คอินได้
            </p>
          </>
        ) : (
          <>
            <p className="text-sm text-gray-600">
              สาขา <span className="font-semibold text-gray-900">{info?.branchName}</span>
            </p>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputMode="numeric"
              autoFocus
              maxLength={6}
              className="mt-3 w-full rounded-lg border border-gray-300 px-4 py-3 text-center text-3xl tracking-[0.4em]"
              placeholder="______"
            />
            {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
            <button
              type="button"
              onClick={() => void verify()}
              disabled={busy || code.trim().length < 4}
              className="mt-5 w-full rounded-lg bg-brand-600 px-4 py-3 font-semibold text-white disabled:opacity-50"
            >
              {busy ? "กำลังยืนยัน..." : "ยืนยันและเริ่มใช้งาน"}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep("code");
                setCode("");
                setError(null);
              }}
              className="mt-2 w-full px-4 py-2 text-sm text-gray-500"
            >
              ย้อนกลับ
            </button>
          </>
        )}
      </div>
    </main>
  );
}
