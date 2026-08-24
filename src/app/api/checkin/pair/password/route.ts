import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { findBranchByTypedCode } from "@/lib/branchCode";
import { checkInAuthMode, verifySharedPassword } from "@/lib/checkInAuth";
import { CHECKIN_COOKIE, CHECKIN_COOKIE_MAX_AGE_SECONDS, signDeviceToken } from "@/lib/checkInDevice";

/** Pair a device with the branch login plus the shared password, for while OTP
 * is switched off. Same outcome as the OTP path: an UNAPPROVED device holding a
 * real cookie, which can do nothing until HR approves it on the attendance
 * page. See src/lib/checkInAuth.ts for why that's where the security lives. */

const schema = z.object({
  branchCode: z.string().min(1).max(120),
  password: z.string().min(1).max(100),
  label: z.string().max(60).optional(),
});

export async function POST(req: NextRequest) {
  if (checkInAuthMode() !== "password") {
    return NextResponse.json({ error: "สาขานี้ใช้การยืนยันด้วย OTP" }, { status: 400 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "กรุณากรอกไอดีประจำสาขาและรหัสผ่าน" }, { status: 400 });
  }

  const branch = await findBranchByTypedCode(parsed.data.branchCode);
  if (!branch || !branch.isActive) return NextResponse.json({ error: "ไม่พบไอดีประจำสาขานี้" }, { status: 404 });
  if (!branch.checkInEnabled) {
    return NextResponse.json({ error: "สาขานี้ยังไม่เปิดใช้งานระบบเช็คอิน กรุณาแจ้ง HR" }, { status: 403 });
  }

  if (!verifySharedPassword(parsed.data.password)) {
    return NextResponse.json({ error: "รหัสผ่านไม่ถูกต้อง" }, { status: 401 });
  }

  const device = await prisma.branchCheckInDevice.create({
    data: {
      branchId: branch.id,
      label: parsed.data.label?.trim() || null,
      userAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
      lastSeenAt: new Date(),
      lastSeenIp: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    },
  });

  const response = NextResponse.json({
    ok: true,
    branch: { id: branch.id, code: branch.code, name: branch.name },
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
