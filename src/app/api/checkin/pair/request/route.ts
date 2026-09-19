import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { findBranchByTypedCode } from "@/lib/branchCode";
import { requestBranchOtp } from "@/lib/branchOtp";
import { otpEnabled, verifySharedPassword } from "@/lib/checkInAuth";
import { createPairedDevice } from "@/lib/checkInDevice";
import { verifyWithIms } from "@/lib/imsAuth";

/** Step 1 of pairing a check-in device: the branch login and the shared
 * password.
 *
 * If the branch has a phone on file AND OTP is currently switched on, that
 * buys an OTP sent to THAT PHONE and nowhere else — the destination never
 * comes from the request. That is the point: the password is a default
 * everybody knows and proves nothing, while reading a code off the shop's
 * phone means being at the shop.
 *
 * Branches whose phone hasn't been recorded yet — or every branch, while
 * otpEnabled() is off — pair on the password alone and skip straight to a
 * device. It's weaker, and it's affordable only because a paired device still
 * records nothing until HR approves it, with the handset and network shown
 * next to the request.
 *
 * Public on purpose: nobody at a branch has a UserAccount. */

const schema = z.object({
  branchCode: z.string().min(1).max(120),
  password: z.string().min(1).max(100),
  label: z.string().max(60).optional(),
});

/** "0812345678" -> "08x-xxx-5678", so staff know which phone to listen to
 * without the endpoint reading out a number to whoever guessed a login. */
function maskPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return "xxx-xxx-xxxx";
  return `${digits.slice(0, 2)}x-xxx-${digits.slice(-4)}`;
}

export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "กรุณากรอกไอดีประจำสาขาและรหัสผ่าน" }, { status: 400 });
  }

  const branch = await findBranchByTypedCode(parsed.data.branchCode);
  if (!branch || !branch.isActive) return NextResponse.json({ error: "ไม่พบไอดีประจำสาขานี้" }, { status: 404 });
  if (!branch.checkInEnabled) {
    return NextResponse.json({ error: "สาขานี้ยังไม่เปิดใช้งานระบบเช็คอิน กรุณาแจ้ง HR" }, { status: 403 });
  }

  // The branch's own IMS password (same login as IMS/CRM) is what staff know;
  // the company-wide shared password stays as the fallback for branches whose
  // login id isn't recorded yet or while the IMS is unreachable.
  const password = parsed.data.password.trim();
  const imsOk = branch.checkInLoginId ? await verifyWithIms(branch.checkInLoginId, password) : false;
  if (!imsOk && !verifySharedPassword(password)) {
    return NextResponse.json({ error: "รหัสผ่านไม่ถูกต้อง" }, { status: 401 });
  }

  // No phone recorded yet, or OTP is switched off company-wide: pair
  // immediately on the password alone and let the approval step carry the
  // weight.
  if (!branch.phone || !otpEnabled()) {
    const { cookie } = await createPairedDevice(req, branch, { label: parsed.data.label });
    const response = NextResponse.json({
      ok: true,
      otpRequired: false,
      branch: { id: branch.id, code: branch.code, name: branch.name },
      approved: false,
    });
    response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  }

  try {
    const result = await requestBranchOtp(branch.id, branch.phone);
    if (!result.sent) {
      const error =
        result.reason === "DAILY_LIMIT"
          ? "ขอรหัสของสาขานี้เกินจำนวนที่กำหนดในวันนี้ กรุณาแจ้ง HR"
          : `เพิ่งส่งรหัสไปแล้ว กรุณารออีก ${result.waitSeconds} วินาที`;
      return NextResponse.json({ error, waitSeconds: result.waitSeconds }, { status: 429 });
    }
    return NextResponse.json({
      ok: true,
      otpRequired: true,
      branchName: branch.name,
      maskedPhone: maskPhone(branch.phone),
      expiresAt: result.expiresAt,
    });
  } catch (error) {
    console.error("[checkin/pair/request]", error);
    return NextResponse.json({ error: "ส่งรหัส OTP ไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 });
  }
}
