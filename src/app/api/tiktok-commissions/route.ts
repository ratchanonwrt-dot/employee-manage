import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { requirePermission, getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import { roundMoney } from "@/lib/payrollCalc";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

// ค่าคอม = (ยอดขาย − 20% ค่าส่งออก) × 3%, frozen into the row at entry time.
// (Kept in sync with the live preview in TiktokCommissionClient.tsx.)
const EXPORT_FEE_RATE = 0.2;
const COMMISSION_RATE = 0.03;
function computeCommission(salesAmount: number): number {
  return roundMoney(salesAmount * (1 - EXPORT_FEE_RATE) * COMMISSION_RATE);
}

export async function GET(req: NextRequest) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });
  const permissions = await getPermissionMap(staff.role);
  const canRecord = hasPermission(permissions, "office.tiktok.record");
  const canApprove = hasPermission(permissions, "office.tiktok.approve");
  if (!canRecord && !canApprove) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const month = req.nextUrl.searchParams.get("month");
  if (!month || !MONTH_RE.test(month)) return NextResponse.json({ error: "กรุณาระบุเดือน (YYYY-MM)" }, { status: 400 });
  const [y, m] = month.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 0));

  const [entries, employees] = await Promise.all([
    prisma.tiktokCommission.findMany({
      where: { date: { gte: start, lte: end } },
      include: {
        employee: { select: { name: true } },
        recordedByUser: { select: { name: true } },
        approvedByUser: { select: { name: true } },
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
    prisma.officeEmployee.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  return NextResponse.json({
    employees,
    entries: entries.map((e) => ({
      id: e.id,
      employeeId: e.employeeId,
      employeeName: e.employee.name,
      date: e.date.toISOString().slice(0, 10),
      salesAmount: Number(e.salesAmount),
      commissionAmount: Number(e.commissionAmount),
      note: e.note,
      groupId: e.groupId,
      recordedByName: e.recordedByUser.name,
      approved: !!e.approvedAt,
      approvedByName: e.approvedByUser?.name ?? null,
      approvedAt: e.approvedAt,
    })),
  });
}

const postSchema = z.object({
  // Almost always one person; two-plus when they went live together off one
  // shared sales figure — each still gets their own full-3% row (see below),
  // never a split share.
  employeeIds: z.array(z.string()).min(1),
  date: z.string().regex(DATE_RE),
  salesAmount: z.number().min(0),
  note: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("office.tiktok.record");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const employeeIds = [...new Set(parsed.data.employeeIds)];
  const targets = await prisma.officeEmployee.findMany({ where: { id: { in: employeeIds } } });
  if (targets.length !== employeeIds.length) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });

  const date = new Date(`${parsed.data.date}T00:00:00.000Z`);
  const commissionAmount = computeCommission(parsed.data.salesAmount);
  // A shared groupId only for a genuine co-live (2+ people) — a solo entry
  // keeps groupId null, matching every row created before this existed.
  const groupId = employeeIds.length > 1 ? crypto.randomUUID() : null;

  const created = await prisma.$transaction(
    employeeIds.map((employeeId) =>
      prisma.tiktokCommission.create({
        data: {
          employeeId,
          date,
          salesAmount: parsed.data.salesAmount,
          commissionAmount,
          note: parsed.data.note,
          groupId,
          recordedByUserId: staff.accountId,
        },
      })
    )
  );

  return NextResponse.json({ ok: true, entries: created.map((e) => ({ id: e.id, commissionAmount: Number(e.commissionAmount) })) });
}
