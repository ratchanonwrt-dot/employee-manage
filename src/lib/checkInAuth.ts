import crypto from "crypto";

/** How a shop proves it may pair a check-in device.
 *
 * Two modes, chosen by whether CHECKIN_SHARED_PASSWORD is set:
 *
 *   password — one password every branch uses. Weak on its own: everyone knows
 *              it, so it proves nothing about who is holding the tablet or
 *              where they are standing.
 *   otp      — a code sent to a phone the person typed, which proves they can
 *              answer that phone and costs money to send.
 *
 * Neither is the security boundary. A freshly paired device is created
 * unapproved and can read nothing and record nothing until someone with
 * attendance.device.manage approves it, having looked at which branch and
 * which contact it claims. That approval is what authorises a device; this
 * step only decides how much nuisance stands in front of requesting one.
 *
 * Switching back to OTP later is deleting the env var — the OTP path stays
 * fully in place either way. */

export type CheckInAuthMode = "password" | "otp";

export function checkInAuthMode(): CheckInAuthMode {
  return process.env.CHECKIN_SHARED_PASSWORD ? "password" : "otp";
}

/** Constant-time comparison. The password is shared and not really a secret,
 * but leaking its length or prefix through timing costs nothing to avoid. */
export function verifySharedPassword(input: string): boolean {
  const expected = process.env.CHECKIN_SHARED_PASSWORD;
  if (!expected) return false;

  const a = Buffer.from(input);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
