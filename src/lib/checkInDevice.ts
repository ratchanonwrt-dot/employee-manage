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
}

/** Guard for the public check-in API routes. Null means "send them back to the
 * pairing screen" — an unpaired, revoked, or disabled-branch device is not an
 * error worth distinguishing to whoever is holding the tablet. */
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
