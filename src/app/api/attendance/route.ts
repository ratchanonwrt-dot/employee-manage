import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";

function parseDate(dateStr: string | null) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export async function GET(req: NextRequest) {
  const staff = await requireStaff(["SUPER_ADMIN", "BRANCH_MANAGER"]);
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const date = parseDate(req.nextUrl.searchParams.get("date"));
  if (!date) return NextResponse.json({ error: "วันที่ไม่ถูกต้อง" }, { status: 400 });

  const staffList = await prisma.staffUser.findMany({
    where: staff.role === "BRANCH_MANAGER" ? { branchId: staff.branchId ?? undefined } : {},
    include: {
      branch: true,
      attendanceRecords: { where: { date } },
    },
    orderBy: { name: "asc" },
  });

  const rows = staffList.map((s) => ({
    id: s.id,
    name: s.name,
    branch: s.branch ? { code: s.branch.code, name: s.branch.name } : null,
    status: s.attendanceRecords[0]?.status ?? "PRESENT",
    note: s.attendanceRecords[0]?.note ?? null,
  }));

  return NextResponse.json({ date: date.toISOString().slice(0, 10), rows });
}

const postSchema = z.object({
  staffId: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["PRESENT", "LEAVE", "ABSENT"]),
  note: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requireStaff(["SUPER_ADMIN", "BRANCH_MANAGER"]);
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const target = await prisma.staffUser.findUnique({ where: { id: parsed.data.staffId } });
  if (!target) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });
  if (staff.role === "BRANCH_MANAGER" && target.branchId !== staff.branchId) {
    return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });
  }

  const date = parseDate(parsed.data.date);
  if (!date) return NextResponse.json({ error: "วันที่ไม่ถูกต้อง" }, { status: 400 });

  const record = await prisma.attendanceRecord.upsert({
    where: { staffId_date: { staffId: parsed.data.staffId, date } },
    create: {
      staffId: parsed.data.staffId,
      date,
      status: parsed.data.status,
      note: parsed.data.note,
      recordedByStaffId: staff.staffId,
    },
    update: {
      status: parsed.data.status,
      note: parsed.data.note,
      recordedByStaffId: staff.staffId,
    },
  });

  return NextResponse.json({ ok: true, record });
}
