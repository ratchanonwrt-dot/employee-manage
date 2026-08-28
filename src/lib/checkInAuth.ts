import crypto from "crypto";

/** The shared password every branch types before an OTP is sent.
 *
 * It is a default that everyone knows, so on its own it proves nothing about
 * who is holding the device. Its job is narrow: stop a stranger who guessed a
 * branch login from making the shop's phone ring, and from queueing pairing
 * requests for HR to wade through.
 *
 * The two things that actually mean something come after it — the OTP goes to
 * the branch's own registered phone, which someone has to be at the shop to
 * answer, and the device still records nothing until HR approves it. */

export function sharedPasswordConfigured(): boolean {
  return Boolean(process.env.CHECKIN_SHARED_PASSWORD);
}

/** Company-wide kill switch for the phone-OTP step, independent of any one
 * branch's phone number. Off for now means every branch pairs on the shared
 * password alone, exactly like a branch with no phone recorded already does —
 * turning OTP back on later is deleting this one env var, not touching the
 * OTP routes or UI, which stay in place untouched. */
export function otpEnabled(): boolean {
  return process.env.CHECKIN_OTP_ENABLED !== "false";
}

/** Constant-time comparison. Barely a secret, but leaking its length through
 * timing costs nothing to avoid. */
export function verifySharedPassword(input: string): boolean {
  const expected = process.env.CHECKIN_SHARED_PASSWORD;
  if (!expected) return false;

  const a = Buffer.from(input);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
