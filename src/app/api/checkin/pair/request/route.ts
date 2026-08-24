import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requestBranchOtp } from "@/lib/branchOtp";

/** Step 1 of pairing a check-in tablet: someone at the shop types the branch
 * code, and the OTP goes to that shop's own phone. Public on purpose — nobody
 * at a branch has a UserAccount — which is why the code alone gets you nothing:
 * you also have to be able to answer the shop's phone. */

const schema = z.object({
  branchCode: z.string().min(1).max(20),
});

/** "0812345678" -> "08x-xxx-5678", so staff know which phone to listen to
 * without the endpoint handing out a full number to anyone who guesses a code. */
function maskPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return "xxx-xxx-xxxx";
  return `${digits.slice(0, 2)}x-xxx-${digits.slice(-4)}`;
}

export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "กรุณากรอกรหัสสาขา" }, { status: 400 });

  const branch = await prisma.branch.findUnique({
    where: { code: parsed.data.branchCode.trim() },
    select: { id: true, name: true, phone: true, isActive: true, checkInEnabled: true },
  });

  if (!branch || !branch.isActive) return NextResponse.json({ error: "ไม่พบรหัสสาขานี้" }, { status: 404 });
  if (!branch.checkInEnabled) {
    return NextResponse.json({ error: "สาขานี้ยังไม่เปิดใช้งานระบบเช็คอิน กรุณาแจ้ง HR" }, { status: 403 });
  }
  if (!branch.phone) {
    return NextResponse.json({ error: "สาขานี้ยังไม่ได้บันทึกเบอร์โทรร้าน กรุณาแจ้ง HR" }, { status: 400 });
  }

  try {
    const result = await requestBranchOtp(branch.id, branch.phone);
    if (!result.sent) {
      return NextResponse.json(
        { error: `เพิ่งส่งรหัสไปแล้ว กรุณารออีก ${result.waitSeconds} วินาที`, waitSeconds: result.waitSeconds },
        { status: 429 }
      );
    }
    return NextResponse.json({
      ok: true,
      branchName: branch.name,
      maskedPhone: maskPhone(branch.phone),
      expiresAt: result.expiresAt,
    });
  } catch (error) {
    console.error("[checkin/pair/request]", error);
    return NextResponse.json({ error: "ส่งรหัส OTP ไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 });
  }
}
