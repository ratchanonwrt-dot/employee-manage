import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { requirePermission } from "@/lib/rolePermissions";

function parseDate(dateStr: string | null) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export async function GET(req: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const date = parseDate(req.nextUrl.searchParams.get("date"));
  if (!date) return NextResponse.json({ error: "วันที่ไม่ถูกต้อง" }, { status: 400 });

  const [employees, records] = await Promise.all([
    prisma.factoryEmployee.findMany({
      where: { isActive: true },
      select: { id: true, name: true, position: true, room: { select: { roomNumber: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.factoryDailyAttendance.findMany({ where: { date } }),
  ]);

  const recordByEmployee = new Map(records.map((r) => [r.employeeId, r]));

  return NextResponse.json({
    date: date.toISOString().slice(0, 10),
    employees: employees.map((e) => {
      const r = recordByEmployee.get(e.id);
      return {
        id: e.id,
        name: e.name,
        position: e.position,
        roomNumber: e.room?.roomNumber ?? null,
        status: r?.status ?? null,
        otHours: r ? Number(r.otHours) : 0,
        otAmount: r ? Number(r.otAmount) : 0,
        note: r?.note ?? null,
      };
    }),
  });
}

const postSchema = z.object({
  employeeId: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["WORKING", "OFF", "LEAVE"]),
  otHours: z.number().min(0).max(24).optional(),
  otAmount: z.number().min(0).optional(),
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
  const otAmount = parsed.data.otAmount ?? 0;

  const record = await prisma.factoryDailyAttendance.upsert({
    where: { employeeId_date: { employeeId: parsed.data.employeeId, date } },
    create: {
      employeeId: parsed.data.employeeId,
      date,
      status: parsed.data.status,
      otHours,
      otAmount,
      note: parsed.data.note,
      recordedByUserId: staff.accountId,
    },
    update: {
      status: parsed.data.status,
      otHours,
      otAmount,
      note: parsed.data.note,
      recordedByUserId: staff.accountId,
    },
  });

  return NextResponse.json({ ok: true, record });
}
