import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { PENDING_APPROVAL_MESSAGE, requireCheckInDevice, touchDevice } from "@/lib/checkInDevice";
import { findRosterEntry, loadBranchRoster } from "@/lib/branchRoster";
import { storeSelfie } from "@/lib/selfieStorage";
import { bangkokTimeLabel, currentWorkDate, earlyOutMinutesFor, lateMinutesFor } from "@/lib/attendance";
import { isBranchOpenOn } from "@/lib/branchClosure";
import { formatDate } from "@/lib/dateFormat";

/** Record one punch from a branch tablet.
 *
 * Two rules make the record worth trusting, and both live here rather than in
 * the UI, because the UI is running on a phone somebody else owns:
 *   - the timestamp is the server's, never the device's;
 *   - a live photo is mandatory (the client opens the front camera and never
 *     offers the gallery, but this endpoint is what actually refuses a punch
 *     that arrives without an image). */

/** A second identical punch this soon after the first is a double-tap or a
 * retry on a flaky connection, not a real second event. */
const DUPLICATE_WINDOW_SECONDS = 120;

export async function POST(req: NextRequest) {
  const device = await requireCheckInDevice();
  if (!device) return NextResponse.json({ error: "อุปกรณ์ยังไม่ได้จับคู่กับสาขา" }, { status: 401 });
  if (!device.approved) {
    return NextResponse.json({ error: PENDING_APPROVAL_MESSAGE, pendingApproval: true }, { status: 403 });
  }

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const employeeId = String(form.get("employeeId") ?? "");
  const direction = String(form.get("direction") ?? "");
  const selfie = form.get("selfie");

  if (!employeeId) return NextResponse.json({ error: "กรุณาเลือกชื่อพนักงาน" }, { status: 400 });
  if (direction !== "IN" && direction !== "OUT") {
    return NextResponse.json({ error: "ต้องระบุว่าเข้างานหรือเลิกงาน" }, { status: 400 });
  }
  if (!(selfie instanceof File) || selfie.size === 0) {
    return NextResponse.json({ error: "ต้องถ่ายรูปก่อนบันทึกเวลา" }, { status: 400 });
  }

  const branch = await prisma.branch.findUnique({
    where: { id: device.branchId },
    select: {
      id: true,
      code: true,
      canRotate: true,
      opensFrom: true,
      closedFrom: true,
      openTime: true,
      closeTime: true,
      halfDayStartTime: true,
      ptOpenTime: true,
    },
  });
  if (!branch) return NextResponse.json({ error: "ไม่พบสาขา" }, { status: 404 });

  const now = new Date();
  const workDate = currentWorkDate(now);

  if (!isBranchOpenOn(branch, workDate)) {
    return NextResponse.json(
      { error: branch.opensFrom && workDate < branch.opensFrom ? `สาขานี้ยังไม่เปิด (เปิดวันที่ ${formatDate(branch.opensFrom)})` : "สาขานี้ปิดแล้ว" },
      { status: 403 }
    );
  }

  const roster = await loadBranchRoster(branch, workDate);
  const entry = findRosterEntry(roster, employeeId);
  if (!entry) {
    return NextResponse.json(
      { error: "ไม่พบชื่อนี้ในทะเบียนพนักงานของสาขานี้ กรุณาแจ้ง HR" },
      { status: 403 }
    );
  }

  // Checked before the upload so a double-tap doesn't cost a blob write.
  const duplicate = await prisma.branchCheckIn.findFirst({
    where: {
      employeeId,
      branchId: branch.id,
      direction,
      at: { gt: new Date(now.getTime() - DUPLICATE_WINDOW_SECONDS * 1000) },
    },
    orderBy: { at: "desc" },
  });
  if (duplicate) {
    return NextResponse.json({
      ok: true,
      duplicate: true,
      name: entry.name,
      direction,
      timeLabel: bangkokTimeLabel(duplicate.at),
      lateMinutes: duplicate.lateMinutes,
    });
  }

  const upload = await storeSelfie(selfie, branch.code);
  if (!upload.ok) return NextResponse.json({ error: upload.error }, { status: 400 });

  const lateMinutes = direction === "IN" ? lateMinutesFor(now, entry.expectedStartMinutes) : null;
  const earlyOutMinutes = direction === "OUT" ? earlyOutMinutesFor(now, entry.expectedEndMinutes) : null;

  const punch = await prisma.branchCheckIn.create({
    data: {
      employeeId,
      branchId: branch.id,
      workDate,
      direction,
      at: now,
      source: "BRANCH_SELFIE",
      selfieUrl: upload.url,
      lateMinutes,
      earlyOutMinutes,
      deviceId: device.deviceId,
      ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      // The roster didn't have them today — flagged here so HR sees it on the
      // attendance page instead of discovering it at payroll close.
      note: entry.scheduled ? null : "ไม่มีในตารางเวรของวันนี้",
    },
  });

  await touchDevice(device.deviceId, req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null);

  return NextResponse.json({
    ok: true,
    name: entry.name,
    direction,
    timeLabel: bangkokTimeLabel(punch.at),
    lateMinutes: punch.lateMinutes,
    earlyOutMinutes: punch.earlyOutMinutes,
    scheduled: entry.scheduled,
  });
}
