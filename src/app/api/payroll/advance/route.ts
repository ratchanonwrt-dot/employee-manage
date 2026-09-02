import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const schema = z.object({
  category: z.enum(["branch", "factory", "office"]),
  employeeId: z.string(),
  // The period this advance belongs to — the entry is dated at rangeEnd so it
  // always lands inside the period being previewed, whichever half it is.
  rangeEnd: z.string().regex(DATE_RE),
  amount: z.number().min(0),
});

/** Sets an employee's เงินเดือนล่วงหน้า for one payroll period straight from
 * the payroll table, instead of making someone open the OT/ขาด/ลา page and add
 * a ledger row by hand. It's still an ordinary ADVANCE ledger entry underneath
 * — one row per employee per period, replaced (not stacked) on each edit, and
 * removed entirely when the amount is cleared to 0.
 *
 * Branch/factory advances still need Manager approval before the period can
 * close, exactly like a hand-entered one, so this never bypasses the gate. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const { category, employeeId, rangeEnd, amount } = parsed.data;

  const permissionKey =
    category === "branch" ? "today.override.edit" : category === "factory" ? "factory.attendance.edit" : "office.attendance.edit";
  const staff = await requirePermission(permissionKey);
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const date = new Date(`${rangeEnd}T00:00:00.000Z`);
  // Period 1 is 1-15, period 2 is 16-end, a whole month is 1-end: deriving the
  // start from rangeEnd's day-of-month covers all three without the client
  // having to send it.
  const day = date.getUTCDate();
  const rangeStart = day <= 15 ? new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)) : new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 16));

  const note = "เงินเดือนล่วงหน้า (แก้จากตารางเงินเดือน)";

  if (category === "office") {
    const target = await prisma.officeEmployee.findUnique({ where: { id: employeeId } });
    if (!target) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });
    await prisma.$transaction([
      prisma.officePayrollAdjustment.deleteMany({ where: { employeeId, type: "ADVANCE", date: { gte: rangeStart, lte: date } } }),
      ...(amount > 0
        ? [prisma.officePayrollAdjustment.create({ data: { employeeId, date, type: "ADVANCE", amount, note, recordedByUserId: staff.accountId } })]
        : []),
    ]);
    return NextResponse.json({ ok: true, amount });
  }

  if (category === "factory") {
    const target = await prisma.factoryEmployee.findUnique({ where: { id: employeeId } });
    if (!target) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });
    await prisma.$transaction([
      prisma.factoryPayrollAdjustment.deleteMany({ where: { employeeId, type: "ADVANCE", date: { gte: rangeStart, lte: date } } }),
      ...(amount > 0
        ? [prisma.factoryPayrollAdjustment.create({ data: { employeeId, date, type: "ADVANCE", amount, note, recordedByUserId: staff.accountId } })]
        : []),
    ]);
    return NextResponse.json({ ok: true, amount });
  }

  const target = await prisma.employee.findUnique({ where: { id: employeeId } });
  if (!target) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });
  await prisma.$transaction([
    prisma.branchPayrollAdjustment.deleteMany({ where: { employeeId, type: "ADVANCE", date: { gte: rangeStart, lte: date } } }),
    ...(amount > 0
      ? [prisma.branchPayrollAdjustment.create({ data: { employeeId, date, type: "ADVANCE", amount, note, recordedByUserId: staff.accountId } })]
      : []),
  ]);
  return NextResponse.json({ ok: true, amount });
}
