import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { PENDING_APPROVAL_MESSAGE, requireCheckInDevice } from "@/lib/checkInDevice";
import { loadBranchRoster } from "@/lib/branchRoster";
import { attendanceState, currentWorkDate, shiftHasEnded, summarizeDay } from "@/lib/attendance";

/** What the tablet shows: today's names for THIS branch and where each person
 * currently stands (not punched in / working / done). Re-fetched after every
 * punch, so two people sharing the tablet always see each other's state. */

export async function GET() {
  const device = await requireCheckInDevice();
  if (!device) return NextResponse.json({ error: "อุปกรณ์ยังไม่ได้จับคู่กับสาขา" }, { status: 401 });
  if (!device.approved) {
    // 403, not 401: the cookie is valid and the tablet should keep it and keep
    // polling, not start pairing over.
    return NextResponse.json(
      { error: PENDING_APPROVAL_MESSAGE, pendingApproval: true, branchName: device.branchName },
      { status: 403 }
    );
  }

  const branch = await prisma.branch.findUnique({
    where: { id: device.branchId },
    select: {
      id: true,
      code: true,
      name: true,
      canRotate: true,
      openTime: true,
      closeTime: true,
      halfDayStartTime: true,
    },
  });
  if (!branch) return NextResponse.json({ error: "ไม่พบสาขา" }, { status: 404 });

  const now = new Date();
  const workDate = currentWorkDate(now);

  const [roster, checkIns] = await Promise.all([
    loadBranchRoster(branch, workDate),
    prisma.branchCheckIn.findMany({
      where: { branchId: branch.id, workDate },
      select: { employeeId: true, direction: true, at: true, lateMinutes: true },
      orderBy: { at: "asc" },
    }),
  ]);

  const punchesByEmployee = new Map<string, typeof checkIns>();
  for (const c of checkIns) {
    const list = punchesByEmployee.get(c.employeeId) ?? [];
    list.push(c);
    punchesByEmployee.set(c.employeeId, list);
  }

  const toCard = (entry: (typeof roster.scheduled)[number]) => {
    const day = summarizeDay(punchesByEmployee.get(entry.employeeId) ?? []);
    return {
      employeeId: entry.employeeId,
      name: entry.name,
      employeeType: entry.employeeType,
      scheduled: entry.scheduled,
      shiftLength: entry.shiftLength,
      state: attendanceState(entry.scheduled, day, shiftHasEnded(workDate, entry.expectedEndMinutes, now)),
      firstInAt: day.firstIn?.at ?? null,
      lastOutAt: day.lastOut?.at ?? null,
      lateMinutes: day.firstIn?.lateMinutes ?? null,
    };
  };

  // Anyone unscheduled who has already punched today belongs on the main list —
  // they're at work, whatever the roster says — not hidden behind "ไม่พบชื่อ".
  const punchedOthers = roster.others.filter((o) => punchesByEmployee.has(o.employeeId));
  const remainingOthers = roster.others.filter((o) => !punchesByEmployee.has(o.employeeId));

  return NextResponse.json({
    branch: { code: branch.code, name: branch.name, openTime: branch.openTime, closeTime: branch.closeTime },
    workDate: workDate.toISOString().slice(0, 10),
    serverTime: now.toISOString(),
    staff: [...roster.scheduled, ...punchedOthers].map(toCard),
    others: remainingOthers.map((o) => ({
      employeeId: o.employeeId,
      name: o.name,
      employeeType: o.employeeType,
    })),
  });
}
