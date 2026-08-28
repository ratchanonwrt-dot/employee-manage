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
  /** Whether the phone-OTP step is switched on company-wide right now — see
   * src/lib/checkInAuth.ts. When off, every branch pairs on the shared
   * password alone regardless of whether it has a phone on file. */
  otpEnabled: boolean;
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

export default function CheckInClient({ initialBranch, initialPending, otpEnabled }: Props) {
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
        otpEnabled={otpEnabled}
        onPaired={(b) => {
          setBranch(b);
          setPending(!b.approved);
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
  // Once a browser has an explicit "denied" recorded for this site, no script
  // can make it show the native camera prompt again — that block exists
  // specifically so a page can't spam someone into allowing it. The one
  // self-serve fix left is the browser's own site-permission control (the
  // lock icon by the address bar), so this flags when to point at it.
  const [permissionDenied, setPermissionDenied] = useState(false);
  // What a black screen with nothing on it actually means, in plain Thai —
  // "กล้องดำ" was reported as a totally blank screen with no clue whether the
  // camera never turned on, permission was denied, or something hung. This is
  // shown the whole time the video area would otherwise just be an empty
  // black box, so there's always SOMETHING readable on screen.
  const [stage, setStage] = useState<"requesting" | "opening">("requesting");
  // Bumping this re-runs the whole camera-acquisition effect below, so
  // someone who just fixed the permission in their browser's own settings can
  // retry in place instead of reloading the page.
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ timeLabel: string; lateMinutes: number | null } | null>(null);

  useEffect(() => {
    let cancelled = false;

    // videoWidth/videoHeight come from loadedmetadata, which on some devices
    // fires BEFORE a real frame has actually decoded — checking only the
    // dimensions (as this used to) can see them already non-zero and skip
    // straight to ready with nothing painted yet, the same black-frame race
    // this is supposed to prevent. readyState >= HAVE_CURRENT_DATA is the
    // actual "a frame exists" signal.
    function hasFrame(v: HTMLVideoElement) {
      return v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0;
    }

    // getUserMedia's own DOMException names, translated to something a shop
    // employee can act on instead of one generic "เปิดกล้องไม่ได้" for every
    // cause — permission denied and "another app is using the camera" need
    // completely different fixes from the person's side.
    function messageFor(err: unknown): string {
      const name = err instanceof DOMException ? err.name : null;
      switch (name) {
        case "NotAllowedError":
        case "PermissionDeniedError":
          return "ไม่ได้รับอนุญาตให้ใช้กล้อง";
        case "NotFoundError":
        case "DevicesNotFoundError":
          return "ไม่พบกล้องในอุปกรณ์นี้";
        case "NotReadableError":
        case "TrackStartError":
          return "กล้องกำลังถูกแอปอื่นใช้งานอยู่ ปิดแอปกล้อง/วิดีโอคอลอื่นแล้วลองใหม่";
        case "OverconstrainedError":
          return "กล้องของอุปกรณ์นี้ใช้กับระบบไม่ได้ ลองเครื่องอื่น";
        case "SecurityError":
          return "เปิดหน้านี้ผ่านลิงก์ที่ไม่ปลอดภัย (ต้องเป็น https)";
        case "TIMEOUT":
          return "ขอสิทธิ์ใช้กล้องนานเกินไป เช็คว่ามีข้อความขอสิทธิ์กล้องเด้งขึ้นมาไหม แล้วลองปิดเปิดหน้านี้ใหม่";
        default:
          return "เปิดกล้องไม่ได้ กรุณาอนุญาตให้เว็บใช้กล้อง แล้วลองใหม่";
      }
    }

    function isDenied(err: unknown): boolean {
      const name = err instanceof DOMException ? err.name : null;
      return name === "NotAllowedError" || name === "PermissionDeniedError";
    }

    async function start() {
      setError(null);
      setPermissionDenied(false);
      try {
        setStage("requesting");
        // getUserMedia can hang indefinitely on some devices — a permission
        // prompt that never surfaces, a WebView quirk — with nothing on
        // screen to say so. A hard timeout turns that into a real error
        // instead of a black screen forever.
        const stream = await Promise.race([
          navigator.mediaDevices.getUserMedia({
            video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new DOMException("", "TIMEOUT")), 12000)),
        ]);
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        setStage("opening");
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        // If the camera hardware dies or another app grabs it mid-session,
        // the video element otherwise just keeps showing its last (possibly
        // black) frame with no signal anything went wrong.
        stream.getVideoTracks()[0]?.addEventListener("ended", () => {
          if (!cancelled) setError("กล้องหลุดการเชื่อมต่อ กรุณาลองใหม่");
        });
        video.srcObject = stream;
        await video.play().catch(() => undefined);

        // getUserMedia granting the camera, and even play() resolving, doesn't
        // mean a real frame has decoded yet — some tablets lag a beat behind
        // both. Tapping "ถ่ายรูป" in that gap draws a blank video onto the
        // canvas, which is exactly what a black/blank selfie is. Wait for an
        // actual frame (or give up after a timeout) instead of trusting play().
        if (!hasFrame(video)) {
          await Promise.race([
            new Promise<void>((resolve) => {
              const check = () => hasFrame(video) && resolve();
              video.addEventListener("loadeddata", check);
              video.addEventListener("canplay", check);
              check(); // in case it became ready while these listeners were being attached
            }),
            new Promise<void>((resolve) => setTimeout(resolve, 8000)),
          ]);
        }
        if (cancelled) return;
        if (!hasFrame(video)) {
          setError("กล้องเปิดแล้วแต่ยังไม่มีภาพ ลองปิดแล้วเปิดหน้านี้ใหม่");
          return;
        }
        // A frame existing isn't the same as a USABLE one — some front
        // cameras take a moment of auto-exposure ramp-up after the very first
        // frame, during which every draw is still genuinely near-black. A
        // short settle window here is cheap insurance against that.
        await new Promise((resolve) => setTimeout(resolve, 400));
        if (cancelled) return;
        setReady(true);
      } catch (err) {
        if (!cancelled) {
          setError(messageFor(err));
          setPermissionDenied(isDenied(err));
        }
      }
    }

    void start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [attempt]);

  async function capture() {
    const video = videoRef.current;
    if (!video || busy) return;
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      setError("กล้องยังไม่มีภาพ กรุณารอสักครู่แล้วลองใหม่");
      return;
    }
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

    // Last line of defence against a black selfie, whatever the cause — a
    // frame the browser insists is "ready" can still be solid black during a
    // camera's auto-exposure ramp-up, or if the stream died the instant after
    // the readiness check above. Reject on the actual pixels rather than
    // trusting any readiness signal, and let the person just try again while
    // the camera is still running.
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    let samples = 0;
    for (let i = 0; i < data.length; i += 4 * 7) {
      sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
      samples++;
    }
    if (samples > 0 && sum / samples < 8) {
      setError("ภาพมืดเกินไป กล้องอาจยังปรับแสงไม่เสร็จ กรุณาลองถ่ายใหม่อีกครั้ง");
      setBusy(false);
      return;
    }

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
              {/* A bare black box with nothing on it is exactly what "กล้องดำ"
                  reports looked like — no way to tell open-and-waiting apart
                  from actually broken. This overlay disappears the moment a
                  real frame exists, or gives way to the error message below. */}
              {!ready && !error && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
                  <div className="h-8 w-8 animate-spin rounded-full border-4 border-white/30 border-t-white" />
                  <p className="text-sm font-medium">
                    {stage === "requesting" ? "กำลังขอสิทธิ์ใช้กล้อง..." : "กำลังเปิดกล้อง..."}
                  </p>
                </div>
              )}
            </div>

            {error && (
              <div className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                <p>{error}</p>
                {/* No script can re-trigger the native permission prompt once
                    denied — that block is deliberate, to stop a page from
                    spamming someone into allowing it. The browser's own
                    site-permission control is the only self-serve fix left,
                    so point at exactly where it lives instead of sending
                    someone to hunt through phone settings. */}
                {permissionDenied && (
                  <>
                    <ol className="mt-2 list-decimal space-y-1 pl-4">
                      <li>แตะไอคอนรูปกุญแจ 🔒 (หรือ ⓘ) ข้างช่อง URL ด้านบนจอ</li>
                      <li>เลือก &quot;สิทธิ์การเข้าถึง&quot; หรือ &quot;Permissions&quot; แล้วหา &quot;กล้อง / Camera&quot;</li>
                      <li>เปลี่ยนเป็น &quot;อนุญาต / Allow&quot;</li>
                      <li>กดปุ่ม &quot;ลองอีกครั้ง&quot; ด้านล่าง</li>
                    </ol>
                    <button
                      type="button"
                      onClick={() => setAttempt((a) => a + 1)}
                      className="mt-3 w-full rounded-lg bg-red-600 px-4 py-2 font-semibold text-white"
                    >
                      ลองอีกครั้ง
                    </button>
                  </>
                )}
              </div>
            )}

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

/** Pairing a device with a branch, in two steps.
 *
 * Step one is the branch login plus the shared password — a default everyone
 * knows, which is why it only gates *requesting* a code. Step two is the code
 * itself, which is sent to the branch's own phone and nowhere else, so
 * finishing this means someone was at the shop to read it.
 *
 * Neither step grants anything by itself: the device that comes out of it is
 * unapproved until HR says otherwise. */
function PairScreen({
  otpEnabled,
  onPaired,
}: {
  otpEnabled: boolean;
  onPaired: (branch: { code: string; name: string; approved: boolean }) => void;
}) {
  const [step, setStep] = useState<"login" | "otp">("login");
  const [branchCode, setBranchCode] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [label, setLabel] = useState("");
  const [info, setInfo] = useState<{ branchName: string; maskedPhone: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function requestOtp() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/checkin/pair/request", {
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
    // Branches with no phone on file have nothing to send a code to, so the
    // password was the whole check and the device already exists.
    if (data.otpRequired === false) {
      onPaired({ code: data.branch.code, name: data.branch.name, approved: data.approved });
      return;
    }
    setInfo({ branchName: data.branchName, maskedPhone: data.maskedPhone });
    setStep("otp");
  }

  async function verify() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/checkin/pair/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ branchCode: branchCode.trim(), code: code.trim(), label: label.trim() || undefined }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "ยืนยันรหัสไม่สำเร็จ");
      return;
    }
    onPaired({ code: data.branch.code, name: data.branch.name, approved: data.approved });
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6">
      <h1 className="text-2xl font-bold text-gray-900">เช็คอินพนักงาน</h1>
      <p className="mt-1 text-sm text-gray-500">
        {step === "login"
          ? "เข้าสู่ระบบด้วยไอดีประจำสาขา เพื่อจับคู่เครื่องนี้ (ทำครั้งเดียว)"
          : `ส่งรหัส 6 หลักไปที่โทรศัพท์ร้าน ${info?.maskedPhone ?? ""} แล้ว`}
      </p>

      <div className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
        {step === "login" ? (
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
            <p className="mt-1 text-xs text-gray-400">ไอดีเดียวกับที่ใช้ล็อกอิน IMS ของสาขา</p>

            <label className="mt-4 block text-sm font-medium text-gray-700">รหัสผ่าน</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && branchCode.trim() && password && void requestOtp()}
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
              onClick={() => void requestOtp()}
              disabled={busy || !branchCode.trim() || !password}
              className="mt-5 w-full rounded-lg bg-brand-600 px-4 py-3 font-semibold text-white disabled:opacity-50"
            >
              {busy ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ"}
            </button>
            <p className="mt-3 text-xs text-gray-400">
              {otpEnabled && "ถ้าสาขามีเบอร์โทรร้านในระบบแล้ว จะมีรหัส OTP ส่งไปที่เบอร์นั้นให้กรอกต่ออีกขั้น "}
              HR ต้องกดอนุมัติเครื่องนี้ก่อนถึงจะเช็คอินได้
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
                setStep("login");
                setCode("");
                setError(null);
              }}
              className="mt-2 w-full px-4 py-2 text-sm text-gray-500"
            >
              ย้อนกลับ
            </button>
            <p className="mt-3 text-xs text-gray-400">หลังยืนยันแล้ว HR ต้องกดอนุมัติเครื่องนี้อีกครั้งก่อนถึงจะเช็คอินได้</p>
          </>
        )}
      </div>
    </main>
  );
}
