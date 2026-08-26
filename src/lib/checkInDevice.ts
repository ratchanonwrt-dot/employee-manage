import crypto from "crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

/** Session handling for a paired check-in tablet. This is deliberately NOT
 * next-auth: the device is not a person and has no UserAccount — it is a piece
 * of hardware that proved, once, via OTP to the shop's phone, that it lives at
 * one particular branch. Everything it can do afterwards is scoped to that
 * branch and to punching. */

export const CHECKIN_COOKIE = "lamunn_checkin_device";

/** Long-lived on purpose: staff punch in at the start of every shift and would
 * abandon the system if it asked the shop phone for an OTP each time. Losing
 * the device is handled by revoking it (isActive = false), which kills the
 * cookie server-side regardless of how long it had left. */
export const CHECKIN_COOKIE_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

function secret(): string {
  const value = process.env.NEXTAUTH_SECRET;
  if (!value) throw new Error("NEXTAUTH_SECRET is required to sign check-in device cookies");
  return value;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function signDeviceToken(deviceId: string): string {
  const expiresAt = Date.now() + CHECKIN_COOKIE_MAX_AGE_SECONDS * 1000;
  const payload = `${deviceId}.${expiresAt}`;
  return `${payload}.${sign(payload)}`;
}

/** Verify the cookie's signature and expiry. Returns the device id, or null for
 * anything tampered with, expired, or malformed. */
export function readDeviceToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [deviceId, expiresAtRaw, signature] = parts;
  const payload = `${deviceId}.${expiresAtRaw}`;

  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  const expiresAt = Number(expiresAtRaw);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return null;
  return deviceId;
}

export interface CheckInDeviceContext {
  deviceId: string;
  branchId: string;
  branchName: string;
  branchCode: string;
  openTime: string;
  closeTime: string;
  halfDayStartTime: string;
  /** False until HR approves this device. Pairing proves someone could answer
   * the phone they typed, which is not the same as being authorised to record
   * attendance for a branch — so an unapproved device is a real, recognised
   * state rather than a rejection, and the tablet shows "waiting for HR"
   * instead of dumping the person back to the code screen. */
  approved: boolean;
}

/** Guard for the public check-in API routes. Null means "send them back to the
 * pairing screen" — an unpaired, revoked, or disabled-branch device is not an
 * error worth distinguishing to whoever is holding the tablet. A device that
 * exists but is not yet approved comes back with approved: false; callers that
 * touch data must check it. */
export async function requireCheckInDevice(): Promise<CheckInDeviceContext | null> {
  const deviceId = readDeviceToken(cookies().get(CHECKIN_COOKIE)?.value);
  if (!deviceId) return null;

  const device = await prisma.branchCheckInDevice.findUnique({
    where: { id: deviceId },
    include: { branch: true },
  });
  if (!device || !device.isActive) return null;
  if (!device.branch.isActive || !device.branch.checkInEnabled) return null;

  return {
    deviceId: device.id,
    branchId: device.branchId,
    branchName: device.branch.name,
    branchCode: device.branch.code,
    openTime: device.branch.openTime,
    closeTime: device.branch.closeTime,
    halfDayStartTime: device.branch.halfDayStartTime,
    approved: device.approvedAt !== null,
  };
}

/** The message an unapproved device gets from every data route, kept in one
 * place so the tablet always explains the same thing. */
export const PENDING_APPROVAL_MESSAGE = "เครื่องนี้รอ HR อนุมัติก่อนใช้งาน";

/** Create the device a successful pairing produces, and the cookie that names
 * it. UNAPPROVED by default: the shared password proves nothing on its own —
 * anyone who knows it can type it in, and it says nothing about whose handset
 * this is. HR granting that, with the handset and network shown next to the
 * request, is what authorises it.
 *
 * `approved: true` is for the one path where that already happened another
 * way: reading a code off the shop's phone, when the OTP itself could only be
 * requested through the central kitchen. That request is the real gate — a
 * second HR approval afterward would just be re-checking the same thing.
 *
 * Shared by both pairing paths so neither can drift into skipping the gate on
 * its own; only the OTP path is allowed to pass `approved: true`. */
export async function createPairedDevice(
  req: Request,
  branch: { id: string; phone?: string | null },
  options: { label?: string; pairedPhone?: string | null; approved?: boolean } = {}
) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const device = await prisma.branchCheckInDevice.create({
    data: {
      branchId: branch.id,
      label: options.label?.trim() || null,
      pairedPhone: options.pairedPhone ?? branch.phone ?? null,
      // Kept so HR can tell the shop's tablet from somebody's own phone.
      userAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
      lastSeenAt: new Date(),
      lastSeenIp: ip,
      // approvedByUserId stays null — the OTP request is what approved this
      // device, not a specific HR account, so there's no one to credit.
      approvedAt: options.approved ? new Date() : null,
    },
  });

  return {
    device,
    cookie: {
      name: CHECKIN_COOKIE,
      value: signDeviceToken(device.id),
      options: {
        httpOnly: true as const,
        sameSite: "lax" as const,
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: CHECKIN_COOKIE_MAX_AGE_SECONDS,
      },
    },
  };
}

/** Best-effort "this tablet is still alive" marker for the device list in HR's
 * settings page. Never blocks a punch — a failed heartbeat write must not cost
 * someone their attendance record. */
export async function touchDevice(deviceId: string, ip: string | null) {
  try {
    await prisma.branchCheckInDevice.update({
      where: { id: deviceId },
      data: { lastSeenAt: new Date(), lastSeenIp: ip ?? undefined },
    });
  } catch {
    // ignore
  }
}
