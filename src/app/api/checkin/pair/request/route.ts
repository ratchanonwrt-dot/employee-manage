import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isThaiMobile, requestBranchOtp } from "@/lib/branchOtp";

/** Step 1 of pairing a check-in tablet: the branch code plus the phone number
 * that should receive the code — POS-style, so a shop can set itself up without
 * HR pre-filling anything. Public on purpose: nobody at a branch has a
 * UserAccount.
 *
 * Because the caller picks the destination number, finishing this flow proves
 * only that they can answer that phone. It does NOT authorise anything — the
 * device it creates can't read or record until HR approves it (see
 * /api/attendance/devices). */

const schema = z.object({
  branchCode: z.string().min(1).max(20),
  phone: z.string().min(9).max(20),
});

export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "กรุณากรอกรหัสสาขาและเบอร์โทร" }, { status: 400 });

  if (!isThaiMobile(parsed.data.phone)) {
    return NextResponse.json({ error: "เบอร์โทรไม่ถูกต้อง (ต้องเป็นเบอร์มือถือไทย)" }, { status: 400 });
  }

  const branch = await prisma.branch.findUnique({
    where: { code: parsed.data.branchCode.trim() },
    select: { id: true, name: true, isActive: true, checkInEnabled: true },
  });

  if (!branch || !branch.isActive) return NextResponse.json({ error: "ไม่พบรหัสสาขานี้" }, { status: 404 });
  if (!branch.checkInEnabled) {
    return NextResponse.json({ error: "สาขานี้ยังไม่เปิดใช้งานระบบเช็คอิน กรุณาแจ้ง HR" }, { status: 403 });
  }

  try {
    const result = await requestBranchOtp(branch.id, parsed.data.phone);
    if (!result.sent) {
      const error =
        result.reason === "DAILY_LIMIT"
          ? "ขอรหัสของสาขานี้เกินจำนวนที่กำหนดในวันนี้ กรุณาแจ้ง HR"
          : `เพิ่งส่งรหัสไปแล้ว กรุณารออีก ${result.waitSeconds} วินาที`;
      return NextResponse.json({ error, waitSeconds: result.waitSeconds }, { status: 429 });
    }
    return NextResponse.json({
      ok: true,
      branchName: branch.name,
      expiresAt: result.expiresAt,
    });
  } catch (error) {
    console.error("[checkin/pair/request]", error);
    return NextResponse.json({ error: "ส่งรหัส OTP ไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 });
  }
}
