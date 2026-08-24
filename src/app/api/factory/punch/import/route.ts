import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/rolePermissions";
import { ingestFactoryPunches, parseAttlog } from "@/lib/factoryPunchIngest";

/** Import an attendance file exported from a terminal that has no network —
 * the LX50 writes "1_attlog.dat" to a USB stick when you pick download on its
 * menu, and this is how that file becomes attendance data.
 *
 * Uploads are previewed before they commit. A file read off a USB stick has no
 * provenance to speak of — wrong device, wrong month, someone's old test file —
 * so the first call reports what it contains and the second one writes it. */

const MAX_SIZE_BYTES = 10 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const staff = await requirePermission("factory.attendance.edit");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const dryRun = String(form?.get("dryRun") ?? "") === "true";

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "กรุณาเลือกไฟล์" }, { status: 400 });
  }
  if (file.size > MAX_SIZE_BYTES) {
    return NextResponse.json({ error: "ไฟล์ใหญ่เกินไป (เกิน 10MB)" }, { status: 400 });
  }

  const { punches, invalidLines } = parseAttlog(await file.text());

  if (punches.length === 0) {
    return NextResponse.json(
      {
        error:
          "อ่านไฟล์นี้ไม่ได้ ไม่พบรายการสแกนเลย — ตรวจว่าเป็นไฟล์ attlog.dat ที่ export จากเครื่องสแกนจริง",
        invalidLines: invalidLines.slice(0, 5),
      },
      { status: 400 }
    );
  }

  const result = await ingestFactoryPunches(punches, {
    deviceSerial: `usb:${file.name}`,
    dryRun,
  });

  const times = punches.map((p) => p.at.getTime());

  return NextResponse.json({
    ok: true,
    dryRun,
    fileName: file.name,
    received: result.received,
    inserted: result.inserted,
    skipped: result.skipped,
    unmapped: result.unmapped,
    perScannerId: result.perScannerId,
    /** Shown so someone can sanity-check they grabbed the right export before
     * committing — a file from the wrong month is the easy mistake here. */
    rangeFrom: new Date(Math.min(...times)).toISOString(),
    rangeTo: new Date(Math.max(...times)).toISOString(),
    invalidLineCount: invalidLines.length,
    invalidLines: invalidLines.slice(0, 5),
  });
}
