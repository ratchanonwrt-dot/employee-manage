import crypto from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

/** OTP for pairing a check-in device to a branch. The code is sent to the
 * SHOP's phone (Branch.phone), not to the employee's — that's the point: only
 * someone standing at that shop can finish the pairing.
 *
 * Same Thaibulksms OTP Console flow as the customer CRM (their server holds and
 * verifies the pin; we only keep the token), with a console-log fallback so the
 * flow is testable locally without SMS credentials. */

const OTP_TTL_MINUTES = Number(process.env.OTP_TTL_MINUTES ?? 5);
const MAX_ATTEMPTS = 5;
/** Don't let one branch's device spam the SMS bill / the shop's phone. */
const RESEND_COOLDOWN_SECONDS = 60;
/** Whoever types the branch code also types the phone the code goes to, so the
 * endpoint can be used to send SMS to arbitrary numbers. The cooldown alone
 * only paces that; this caps what one branch code can cost in a day. */
const MAX_REQUESTS_PER_BRANCH_PER_DAY = 20;
const THAIBULKSMS_BASE = "https://otp.thaibulksms.com/v1/otp";

function generateNumericCode(length = 6) {
  const max = 10 ** length;
  return crypto.randomInt(0, max).toString().padStart(length, "0");
}

function thaibulksmsConfigured() {
  return Boolean(process.env.SMS_API_KEY && process.env.SMS_API_SECRET);
}

/** 08x-xxx-xxxx / +66… as typed -> the 66xxxxxxxxx form the gateway wants. */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("66")) return digits;
  if (digits.startsWith("0")) return `66${digits.slice(1)}`;
  return digits;
}

/** A Thai mobile number, checked before we pay to send anything to it.
 * Normalised form is 66 + 9 digits starting with 6, 8, or 9. */
export function isThaiMobile(raw: string): boolean {
  return /^66[689]\d{8}$/.test(normalizePhone(raw));
}

async function thaibulksmsRequest(msisdn: string): Promise<{ token: string }> {
  const res = await fetch(`${THAIBULKSMS_BASE}/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key: process.env.SMS_API_KEY, secret: process.env.SMS_API_SECRET, msisdn }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? "ส่งรหัส OTP ไม่สำเร็จ");
  return { token: data.data.token };
}

async function thaibulksmsVerify(token: string, pin: string): Promise<{ ok: boolean; reason?: string }> {
  const res = await fetch(`${THAIBULKSMS_BASE}/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key: process.env.SMS_API_KEY, secret: process.env.SMS_API_SECRET, token, pin }),
  });
  if (res.ok) return { ok: true };

  const data = await res.json().catch(() => null);
  const message: string = data?.error?.message ?? "";
  if (message.toLowerCase().includes("expire")) return { ok: false, reason: "EXPIRED" };
  return { ok: false, reason: "INCORRECT" };
}

export async function requestBranchOtp(branchId: string, phone: string) {
  const recent = await prisma.branchOtpCode.findFirst({
    where: { branchId, createdAt: { gt: new Date(Date.now() - RESEND_COOLDOWN_SECONDS * 1000) } },
    orderBy: { createdAt: "desc" },
  });
  if (recent) {
    const waitSeconds = Math.ceil((recent.createdAt.getTime() + RESEND_COOLDOWN_SECONDS * 1000 - Date.now()) / 1000);
    return { sent: false as const, reason: "COOLDOWN" as const, waitSeconds };
  }

  const todayCount = await prisma.branchOtpCode.count({
    where: { branchId, createdAt: { gt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
  });
  if (todayCount >= MAX_REQUESTS_PER_BRANCH_PER_DAY) {
    return { sent: false as const, reason: "DAILY_LIMIT" as const, waitSeconds: 0 };
  }

  const msisdn = normalizePhone(phone);
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);

  if (thaibulksmsConfigured()) {
    const { token } = await thaibulksmsRequest(msisdn);
    await prisma.branchOtpCode.create({ data: { branchId, phone: msisdn, token, expiresAt } });
    return { sent: true as const, expiresAt };
  }

  const code = generateNumericCode();
  const codeHash = await bcrypt.hash(code, 10);
  await prisma.branchOtpCode.create({ data: { branchId, phone: msisdn, codeHash, expiresAt } });
  console.warn(`[branch-otp] SMS_API_KEY not set — OTP for branch ${branchId} (${msisdn}) is: ${code}`);
  return { sent: true as const, expiresAt };
}

/** Verified against the branch AND the phone that was typed at request time, so
 * a code sent to one number can't be redeemed by claiming another. */
export async function verifyBranchOtp(
  branchId: string,
  phone: string,
  code: string
): Promise<{ ok: boolean; reason?: string; phone?: string }> {
  const msisdn = normalizePhone(phone);
  const record = await prisma.branchOtpCode.findFirst({
    where: { branchId, phone: msisdn, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });

  if (!record) return { ok: false, reason: "NOT_FOUND" };
  if (record.expiresAt < new Date()) return { ok: false, reason: "EXPIRED" };
  if (record.attempts >= MAX_ATTEMPTS) return { ok: false, reason: "TOO_MANY_ATTEMPTS" };

  const consume = () => prisma.branchOtpCode.update({ where: { id: record.id }, data: { consumedAt: new Date() } });
  const countAttempt = () =>
    prisma.branchOtpCode.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });

  if (record.token) {
    const result = await thaibulksmsVerify(record.token, code);
    if (!result.ok) {
      await countAttempt();
      return result;
    }
    await consume();
    return { ok: true, phone: msisdn };
  }

  const match = record.codeHash ? await bcrypt.compare(code, record.codeHash) : false;
  if (!match) {
    await countAttempt();
    return { ok: false, reason: "INCORRECT" };
  }

  await consume();
  return { ok: true, phone: msisdn };
}

export const OTP_ERROR_MESSAGE: Record<string, string> = {
  NOT_FOUND: "ยังไม่ได้ขอรหัส หรือรหัสถูกใช้ไปแล้ว",
  EXPIRED: "รหัสหมดอายุแล้ว กรุณาขอรหัสใหม่",
  TOO_MANY_ATTEMPTS: "กรอกผิดหลายครั้งเกินไป กรุณาขอรหัสใหม่",
  INCORRECT: "รหัสไม่ถูกต้อง",
};
