import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { loadAttendanceDay } from "@/lib/attendanceReport";
import { findRosterEntry, loadBranchRoster } from "@/lib/branchRoster";
import { earlyOutMinutesFor, lateMinutesFor, parseHhMm, workDateFor } from "@/lib/attendance";

function parseDate(dateStr: string | null) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export async function GET(req: NextRequest) {
  const staff = await requirePermission("attendance.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const date = parseDate(req.nextUrl.searchParams.get("date"));
  if (!date) return NextResponse.json({ error: "วันที่ไม่ถูกต้อง" }, { status: 400 });

  const branchId = req.nextUrl.searchParams.get("branchId");
  const [day, branches] = await Promise.all([
    loadAttendanceDay(date, branchId || null),
    prisma.branch.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
  ]);

  return NextResponse.json({ ...day, allBranches: branches });
}

/** HR keying in a punch that never made it through the tablet — the device was
 * down, someone forgot, the shop's wifi died. Deliberately marked MANUAL and
 * stamped with who entered it, so a hand-typed time is never mistaken for a
 * photographed one on the review screen or in an audit. */
const manualSchema = z.object({
  employeeId: z.string(),
  branchId: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  direction: z.enum(["IN", "OUT"]),
  time: z.string().regex(/^\d{1,2}:\d{2}$/),
  note: z.string().max(200).optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("attendance.edit");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const parsed = manualSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  }

  const minutes = parseHhMm(parsed.data.time);
  if (minutes === null) return NextResponse.json({ error: "เวลาไม่ถูกต้อง" }, { status: 400 });

  const branch = await prisma.branch.findUnique({
    where: { id: parsed.data.branchId },
    select: { id: true, canRotate: true, openTime: true, closeTime: true, halfDayStartTime: true, ptOpenTime: true },
  });
  if (!branch) return NextResponse.json({ error: "ไม่พบสาขา" }, { status: 404 });

  // The typed "HH:MM" is Bangkok local on the chosen date; store the instant.
  const at = new Date(`${parsed.data.date}T00:00:00.000Z`);
  at.setUTCMinutes(at.getUTCMinutes() + minutes - 7 * 60);
  const workDate = workDateFor(at);

  const roster = await loadBranchRoster(branch, workDate);
  const entry = findRosterEntry(roster, parsed.data.employeeId);

  const punch = await prisma.branchCheckIn.create({
    data: {
      employeeId: parsed.data.employeeId,
      branchId: branch.id,
      workDate,
      direction: parsed.data.direction,
      at,
      source: "MANUAL",
      lateMinutes: parsed.data.direction === "IN" ? lateMinutesFor(at, entry?.expectedStartMinutes ?? null) : null,
      earlyOutMinutes:
        parsed.data.direction === "OUT" ? earlyOutMinutesFor(at, entry?.expectedEndMinutes ?? null) : null,
      note: parsed.data.note ?? null,
      recordedByUserId: staff.accountId,
    },
  });

  return NextResponse.json({ ok: true, punch });
}
