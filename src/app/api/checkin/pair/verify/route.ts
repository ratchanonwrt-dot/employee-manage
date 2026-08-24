import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyBranchOtp, OTP_ERROR_MESSAGE } from "@/lib/branchOtp";
import { findBranchByTypedCode } from "@/lib/branchCode";
import { createPairedDevice } from "@/lib/checkInDevice";

/** Step 2 of pairing: the code read off the shop's phone buys this device a
 * long-lived, branch-scoped cookie, so staff never see a login screen again —
 * until HR revokes the device.
 *
 * The device is created UNAPPROVED. Answering the shop's phone is good evidence
 * of being at the shop, but it isn't the same as being authorised to record
 * that shop's attendance, and it says nothing about whose handset this is. HR
 * approving the device — with its model and origin shown next to it — is what
 * grants that. Until then the cookie is real and every data route refuses it. */

const schema = z.object({
  branchCode: z.string().min(1).max(120),
  code: z.string().min(4).max(10),
  label: z.string().max(60).optional(),
});

export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const branch = await findBranchByTypedCode(parsed.data.branchCode);
  if (!branch || !branch.isActive) return NextResponse.json({ error: "ไม่พบไอดีประจำสาขานี้" }, { status: 404 });
  if (!branch.checkInEnabled) {
    return NextResponse.json({ error: "สาขานี้ยังไม่เปิดใช้งานระบบเช็คอิน กรุณาแจ้ง HR" }, { status: 403 });
  }

  const result = await verifyBranchOtp(branch.id, parsed.data.code.trim());
  if (!result.ok) {
    const message = OTP_ERROR_MESSAGE[result.reason ?? "INCORRECT"] ?? "รหัสไม่ถูกต้อง";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const { cookie } = await createPairedDevice(req, branch, {
    label: parsed.data.label,
    pairedPhone: result.phone ?? branch.phone,
  });

  const response = NextResponse.json({
    ok: true,
    branch: { id: branch.id, code: branch.code, name: branch.name },
    approved: false,
  });
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
