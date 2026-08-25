import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { requirePermission } from "@/lib/rolePermissions";
import { derivePeriodDates } from "@/lib/payrollCalc";

const periodTypeSchema = z.enum(["BRANCH_PERIOD_1", "BRANCH_PERIOD_2", "PART_TIME_WEEKLY"]);

export async function GET(req: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const periodTypeParsed = periodTypeSchema.safeParse(req.nextUrl.searchParams.get("periodType"));
  if (!periodTypeParsed.success) return NextResponse.json({ error: "periodType ไม่ถูกต้อง" }, { status: 400 });
  const periodType = periodTypeParsed.data;
  const month = req.nextUrl.searchParams.get("month") ?? undefined;
  const weekStart = req.nextUrl.searchParams.get("weekStart") ?? undefined;

  let periodStart: Date, periodEnd: Date;
  try {
    ({ periodStart, periodEnd } = derivePeriodDates(periodType, { month, weekStart }));
  } catch {
    return NextResponse.json({ error: "กรุณาระบุ month หรือ weekStart ให้ตรงกับ periodType" }, { status: 400 });
  }

  // PT weekly only lists branches that actually had a PT call-in that week — a branch
  // with none has nothing to review and shouldn't need a confirmation click either (see
  // the matching filter in the close-period gate at /api/payroll/periods).
  const branchWhere =
    periodType === "PART_TIME_WEEKLY"
      ? {
          isActive: true,
          id: {
            in: (
              await prisma.dailyShiftOverride.findMany({
                where: { date: { gte: periodStart, lte: periodEnd }, status: "WORKING" as const, branchId: { not: null }, employee: { employeeType: "PART_TIME" as const } },
                select: { branchId: true },
                distinct: ["branchId"],
              })
            ).map((o) => o.branchId!),
          },
        }
      : { isActive: true };

  const [branches, confirmations] = await Promise.all([
    prisma.branch.findMany({ where: branchWhere, orderBy: { code: "asc" } }),
    prisma.branchPeriodConfirmation.findMany({
      where: { periodType, periodStart },
      include: { confirmedByUser: { select: { name: true } } },
    }),
  ]);
  const confirmationByBranchId = new Map(confirmations.map((c) => [c.branchId, c]));

  const rows = branches.map((b) => {
    const c = confirmationByBranchId.get(b.id);
    return {
      branchId: b.id,
      code: b.code,
      name: b.name,
      confirmed: !!c,
      confirmedByName: c?.confirmedByUser.name ?? null,
      confirmedAt: c?.confirmedAt ?? null,
    };
  });

  return NextResponse.json({ periodType, periodStart: periodStart.toISOString().slice(0, 10), rows, allConfirmed: rows.every((r) => r.confirmed) });
}

const postSchema = z.object({
  branchId: z.string(),
  periodType: periodTypeSchema,
  month: z.string().optional(),
  weekStart: z.string().optional(),
  note: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("payroll.branchReview.confirm");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const branch = await prisma.branch.findUnique({ where: { id: parsed.data.branchId } });
  if (!branch) return NextResponse.json({ error: "ไม่พบสาขา" }, { status: 404 });

  let periodStart: Date;
  try {
    periodStart = derivePeriodDates(parsed.data.periodType, { month: parsed.data.month, weekStart: parsed.data.weekStart }).periodStart;
  } catch {
    return NextResponse.json({ error: "กรุณาระบุ month หรือ weekStart ให้ตรงกับ periodType" }, { status: 400 });
  }

  const periodEnd = derivePeriodDates(parsed.data.periodType, { month: parsed.data.month, weekStart: parsed.data.weekStart }).periodEnd;

  const [confirmation] = await prisma.$transaction([
    prisma.branchPeriodConfirmation.upsert({
      where: { branchId_periodType_periodStart: { branchId: parsed.data.branchId, periodType: parsed.data.periodType, periodStart } },
      create: {
        branchId: parsed.data.branchId,
        periodType: parsed.data.periodType,
        periodStart,
        confirmedByUserId: staff.accountId,
        note: parsed.data.note,
      },
      update: { confirmedByUserId: staff.accountId, note: parsed.data.note },
    }),
    // Confirming the branch's roster IS approving that it's correct — a
    // separate manual pass over the same entries in the Approve screen would
    // just be re-checking the same "did this person really work" question.
    prisma.dailyShiftOverride.updateMany({
      where: { branchId: parsed.data.branchId, date: { gte: periodStart, lte: periodEnd }, approvedAt: null },
      data: { approvedByUserId: staff.accountId, approvedAt: new Date() },
    }),
  ]);

  return NextResponse.json({ ok: true, confirmation });
}
