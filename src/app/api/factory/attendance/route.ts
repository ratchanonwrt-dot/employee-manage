import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { requirePermission } from "@/lib/rolePermissions";
import { lateMinutesAgainst, resolveFactoryShift, shiftInstants } from "@/lib/attendance";

function parseDate(dateStr: string | null) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export async function GET(req: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const date = parseDate(req.nextUrl.searchParams.get("date"));
  if (!date) return NextResponse.json({ error: "วันที่ไม่ถูกต้อง" }, { status: 400 });

  const [employees, records, punches] = await Promise.all([
    prisma.factoryEmployee.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        position: true,
        scannerUserId: true,
        shiftStartTime: true,
        shiftEndTime: true,
        room: { select: { roomNumber: true } },
        team: { select: { name: true, startTime: true, endTime: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.factoryDailyAttendance.findMany({ where: { date } }),
    prisma.factoryPunch.findMany({ where: { workDate: date }, orderBy: { at: "asc" } }),
  ]);

  const recordByEmployee = new Map(records.map((r) => [r.employeeId, r]));

  // The terminal's punches for the day, reduced to first-in / last-out. Kept
  // alongside — never merged into — FactoryDailyAttendance: that row is HR's
  // decision about the day, this is the machine's evidence for it.
  const punchesByEmployee = new Map<string, typeof punches>();
  for (const p of punches) {
    if (!p.employeeId) continue;
    const list = punchesByEmployee.get(p.employeeId) ?? [];
    list.push(p);
    punchesByEmployee.set(p.employeeId, list);
  }

  const scanTimes = (employee: (typeof employees)[number]) => {
    const { startTime, endTime, startMinutes, endMinutes, perPerson } = resolveFactoryShift(employee);

    const own = punchesByEmployee.get(employee.id) ?? [];
    if (own.length === 0) {
      return { firstInAt: null, lastOutAt: null, lateMinutes: null, startTime, endTime, shiftPerPerson: perPerson };
    }
    // A terminal that reports in/out state is believed; one that doesn't (the
    // common cheap configuration) gets the first and last punch of the day read
    // as arrival and departure. Staff don't scan for their meal break, so a
    // normal day is exactly two punches either way.
    const ins = own.filter((p) => p.direction === "IN");
    const outs = own.filter((p) => p.direction === "OUT");
    const firstIn = ins[0] ?? own[0];
    const lastOut = outs.length ? outs[outs.length - 1] : own.length > 1 ? own[own.length - 1] : null;

    // Lateness is measured against the shift's real start INSTANT, not its
    // time-of-day: for a night team starting 17:00, an arrival at 00:30 is four
    // hours late, but comparing clock times alone would read it as early.
    const expectedStart =
      startMinutes !== null && endMinutes !== null
        ? shiftInstants(date, startMinutes, endMinutes).startAt
        : null;

    return {
      firstInAt: firstIn.at,
      lastOutAt: lastOut?.at ?? null,
      lateMinutes: lateMinutesAgainst(firstIn.at, expectedStart),
      startTime,
      endTime,
      shiftPerPerson: perPerson,
    };
  };

  // Enrollment numbers the terminal sent that nobody has claimed yet — shown on
  // the page so HR can attach them to a person in one click.
  const unmappedCounts = new Map<string, { count: number; lastAt: Date }>();
  for (const p of punches) {
    if (p.employeeId) continue;
    const current = unmappedCounts.get(p.scannerUserId);
    if (!current) unmappedCounts.set(p.scannerUserId, { count: 1, lastAt: p.at });
    else {
      current.count += 1;
      if (p.at > current.lastAt) current.lastAt = p.at;
    }
  }

  return NextResponse.json({
    date: date.toISOString().slice(0, 10),
    employees: employees.map((e) => {
      const r = recordByEmployee.get(e.id);
      return {
        id: e.id,
        name: e.name,
        position: e.position,
        roomNumber: e.room?.roomNumber ?? null,
        scannerUserId: e.scannerUserId,
        teamName: e.team?.name ?? null,
        status: r?.status ?? null,
        otHours: r ? Number(r.otHours) : 0,
        note: r?.note ?? null,
        ...scanTimes(e),
      };
    }),
    unmappedScannerIds: [...unmappedCounts.entries()].map(([scannerUserId, v]) => ({
      scannerUserId,
      count: v.count,
      lastAt: v.lastAt,
    })),
  });
}

const postSchema = z.object({
  employeeId: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["WORKING", "OFF"]),
  otHours: z.number().min(0).max(24).optional(),
  note: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("factory.attendance.edit");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const target = await prisma.factoryEmployee.findUnique({ where: { id: parsed.data.employeeId } });
  if (!target) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });

  const date = parseDate(parsed.data.date)!;
  const otHours = parsed.data.otHours ?? 0;

  const record = await prisma.factoryDailyAttendance.upsert({
    where: { employeeId_date: { employeeId: parsed.data.employeeId, date } },
    create: {
      employeeId: parsed.data.employeeId,
      date,
      status: parsed.data.status,
      otHours,
      note: parsed.data.note,
      recordedByUserId: staff.accountId,
    },
    update: {
      status: parsed.data.status,
      otHours,
      note: parsed.data.note,
      recordedByUserId: staff.accountId,
    },
  });

  return NextResponse.json({ ok: true, record });
}
