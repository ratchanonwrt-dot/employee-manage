import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";

function parseDate(dateStr: string | null) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  return new Date(`${dateStr}T00:00:00.000Z`);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  const staff = await requirePermission("office.attendance.edit");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const startStr = req.nextUrl.searchParams.get("start");
  const endStr = req.nextUrl.searchParams.get("end");
  if (!startStr || !endStr || !DATE_RE.test(startStr) || !DATE_RE.test(endStr)) {
    return NextResponse.json({ error: "กรุณาระบุวันที่เริ่ม-สิ้นสุด (YYYY-MM-DD)" }, { status: 400 });
  }
  const start = parseDate(startStr)!;
  const end = parseDate(endStr)!;

  const [entries, employees] = await Promise.all([
    prisma.officePayrollAdjustment.findMany({
      where: { date: { gte: start, lte: end } },
      include: { employee: { select: { name: true } }, recordedByUser: { select: { name: true } } },
      orderBy: { date: "desc" },
    }),
    prisma.officeEmployee.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  return NextResponse.json({ employees, entries: entries.map(toEntryDto) });
}

// One shape for both the list and a freshly created entry, so the page can
// drop the new row straight into its table instead of re-downloading the list.
function toEntryDto(e: {
  id: string;
  employeeId: string;
  employee: { name: string };
  date: Date;
  type: string;
  amount: unknown;
  note: string | null;
  recordedByUser: { name: string };
  createdAt: Date;
}) {
  return {
    id: e.id,
    employeeId: e.employeeId,
    employeeName: e.employee.name,
    date: e.date.toISOString().slice(0, 10),
    type: e.type,
    amount: Number(e.amount),
    note: e.note,
    recordedByName: e.recordedByUser.name,
    createdAt: e.createdAt,
  };
}

const postSchema = z
  .object({
    employeeId: z.string(),
    date: z.string().regex(DATE_RE),
    // ADVANCE excluded on purpose — same as branch/factory, it's entered only
    // via POST /api/payroll/advance (the payroll table's own column).
    type: z.enum([
      "OT", "ABSENCE", "LEAVE", "LATE", "HOLIDAY", "TRANSPORT_ADVANCE", "TRANSPORT_REPAY",
      "OTHER_INCOME", "OTHER_DEDUCTION", "REWARD", "BACK_PAY", "BONUS", "OTHER_ADVANCE", "WELFARE_FUND",
    ]),
    amount: z.number().min(0),
    note: z.string().optional(),
  })
  // "ลาไม่หักเงิน" — a LEAVE entry with amount 0 — must explain why it isn't docked.
  // Same rule as branch/factory now that office's ledger supports real deductions.
  .refine((data) => !(data.type === "LEAVE" && data.amount === 0 && !data.note?.trim()), {
    message: "ลาไม่หักเงิน (ยอด 0) ต้องกรอกหมายเหตุว่าทำไมไม่หัก",
    path: ["note"],
  });

export async function POST(req: NextRequest) {
  const staff = await requirePermission("office.attendance.edit");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const target = await prisma.officeEmployee.findUnique({ where: { id: parsed.data.employeeId } });
  if (!target) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });

  const date = parseDate(parsed.data.date)!;

  const entry = await prisma.officePayrollAdjustment.create({
    data: {
      employeeId: parsed.data.employeeId,
      date,
      type: parsed.data.type,
      amount: parsed.data.amount,
      note: parsed.data.note,
      recordedByUserId: staff.accountId,
    },
    include: { employee: { select: { name: true } }, recordedByUser: { select: { name: true } } },
  });

  return NextResponse.json({ ok: true, entry: toEntryDto(entry) });
}
