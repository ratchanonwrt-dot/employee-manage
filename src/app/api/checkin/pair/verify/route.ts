import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyBranchOtp, OTP_ERROR_MESSAGE } from "@/lib/branchOtp";
import { findBranchByTypedCode } from "@/lib/branchCode";
import { CHECKIN_COOKIE, CHECKIN_COOKIE_MAX_AGE_SECONDS, signDeviceToken } from "@/lib/checkInDevice";

/** Step 2 of pairing: the code buys this tablet a long-lived, branch-scoped
 * cookie, so staff never see OTP again — until HR revokes the device.
 *
 * The device is created UNAPPROVED. Since the person pairing chose which phone
 * the code went to, this step establishes identity of a phone, not authority
 * over a branch; HR approving the device on the attendance page is what grants
 * that. Until then the cookie is real but every data route refuses it. */

const schema = z.object({
  // Long enough for a full login email, not just a short branch code.
  branchCode: z.string().min(1).max(120),
  phone: z.string().min(9).max(20),
  code: z.string().min(4).max(10),
  label: z.string().max(60).optional(),
});

export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const branch = await findBranchByTypedCode(parsed.data.branchCode);
  if (!branch || !branch.isActive) return NextResponse.json({ error: "ไม่พบรหัสสาขานี้" }, { status: 404 });
  if (!branch.checkInEnabled) {
    return NextResponse.json({ error: "สาขานี้ยังไม่เปิดใช้งานระบบเช็คอิน กรุณาแจ้ง HR" }, { status: 403 });
  }

  const result = await verifyBranchOtp(branch.id, parsed.data.phone, parsed.data.code.trim());
  if (!result.ok) {
    const message = OTP_ERROR_MESSAGE[result.reason ?? "INCORRECT"] ?? "รหัสไม่ถูกต้อง";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const device = await prisma.branchCheckInDevice.create({
    data: {
      branchId: branch.id,
      label: parsed.data.label?.trim() || null,
      pairedPhone: result.phone ?? null,
      userAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
      lastSeenAt: new Date(),
      lastSeenIp: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    },
  });

  const response = NextResponse.json({
    ok: true,
    branch: { id: branch.id, code: branch.code, name: branch.name },
    // Never approved at creation — the tablet shows a "waiting for HR" screen.
    approved: false,
  });
  response.cookies.set(CHECKIN_COOKIE, signDeviceToken(device.id), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CHECKIN_COOKIE_MAX_AGE_SECONDS,
  });
  return response;
}
