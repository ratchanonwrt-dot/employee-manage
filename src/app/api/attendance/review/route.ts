import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { loadAttendanceFindings } from "@/lib/attendanceReport";

/** The bridge from attendance evidence to payroll: everything in a pay period
 * that a manager should look at before the period is closed. */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  const staff = await requirePermission("attendance.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const startStr = req.nextUrl.searchParams.get("start");
  const endStr = req.nextUrl.searchParams.get("end");
  if (!startStr || !endStr || !DATE_RE.test(startStr) || !DATE_RE.test(endStr)) {
    return NextResponse.json({ error: "กรุณาระบุวันที่เริ่ม-สิ้นสุด (YYYY-MM-DD)" }, { status: 400 });
  }

  const findings = await loadAttendanceFindings(
    new Date(`${startStr}T00:00:00.000Z`),
    new Date(`${endStr}T00:00:00.000Z`)
  );

  return NextResponse.json({ findings });
}

const postSchema = z.object({
  items: z
    .array(
      z.object({
        employeeId: z.string(),
        date: z.string().regex(DATE_RE),
        type: z.enum(["ABSENCE", "LATE"]),
        amount: z.number().min(0),
        note: z.string().max(200).optional(),
      })
    )
    .min(1)
    .max(500),
});

/** Create the deduction entries a manager ticked. Amounts come from the form,
 * never from a formula here — same rule as the rest of the adjustment ledger:
 * a person decides what a missed day costs. */
export async function POST(req: NextRequest) {
  const staff = await requirePermission("attendance.adjustment.generate");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  }

  // Re-check for an existing LATE/ABSENCE on each day rather than trusting the
  // flags the page was rendered with — two managers reviewing the same period
  // at once is exactly how someone gets docked twice.
  const dates = parsed.data.items.map((i) => new Date(`${i.date}T00:00:00.000Z`));
  const existing = await prisma.branchPayrollAdjustment.findMany({
    where: {
      employeeId: { in: parsed.data.items.map((i) => i.employeeId) },
      date: { in: dates },
      type: { in: ["ABSENCE", "LATE"] },
    },
    select: { employeeId: true, date: true },
  });
  const existingKeys = new Set(existing.map((e) => `${e.employeeId}|${e.date.toISOString().slice(0, 10)}`));

  const toCreate = parsed.data.items.filter((i) => !existingKeys.has(`${i.employeeId}|${i.date}`));

  const created = toCreate.length
    ? await prisma.branchPayrollAdjustment.createMany({
        data: toCreate.map((i) => ({
          employeeId: i.employeeId,
          date: new Date(`${i.date}T00:00:00.000Z`),
          type: i.type,
          amount: i.amount,
          note: i.note ?? (i.type === "ABSENCE" ? "ไม่พบการเช็คอินในวันที่มีตารางเวร" : "เช็คอินสายเกินเวลาผ่อนผัน"),
          recordedByUserId: staff.accountId,
        })),
      })
    : { count: 0 };

  return NextResponse.json({
    ok: true,
    created: created.count,
    skipped: parsed.data.items.length - toCreate.length,
  });
}
