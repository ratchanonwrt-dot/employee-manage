import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { requirePermission } from "@/lib/rolePermissions";

type Kind = "schedule" | "branch-adjustments" | "factory-adjustments";

function parseDate(dateStr: string | null) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function isKind(v: string): v is Kind {
  return v === "schedule" || v === "branch-adjustments" || v === "factory-adjustments";
}

export async function GET(req: NextRequest, { params }: { params: { kind: string } }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });
  if (!isKind(params.kind)) return NextResponse.json({ error: "ไม่ถูกต้อง" }, { status: 400 });

  const start = parseDate(req.nextUrl.searchParams.get("start"));
  const end = parseDate(req.nextUrl.searchParams.get("end"));
  if (!start || !end) return NextResponse.json({ error: "กรุณาระบุวันที่เริ่ม-สิ้นสุด (YYYY-MM-DD)" }, { status: 400 });

  if (params.kind === "schedule") {
    const rows = await prisma.dailyShiftOverride.findMany({
      where: { date: { gte: start, lte: end } },
      include: {
        employee: { select: { name: true, employeeType: true } },
        branch: { select: { name: true } },
        recordedByUser: { select: { name: true } },
        approvedByUser: { select: { name: true } },
      },
      orderBy: { date: "desc" },
    });
    return NextResponse.json({
      entries: rows.map((r) => ({
        id: r.id,
        employeeId: r.employeeId,
        employeeName: r.employee.name,
        employeeType: r.employee.employeeType,
        date: r.date.toISOString().slice(0, 10),
        status: r.status,
        branchName: r.branch?.name ?? null,
        shiftLength: r.shiftLength,
        specialRateAmount: r.specialRateAmount != null ? Number(r.specialRateAmount) : null,
        note: r.note,
        recordedByName: r.recordedByUser.name,
        approvedByName: r.approvedByUser?.name ?? null,
        approvedAt: r.approvedAt,
      })),
    });
  }

  if (params.kind === "branch-adjustments") {
    const rows = await prisma.branchPayrollAdjustment.findMany({
      where: { date: { gte: start, lte: end } },
      include: {
        employee: { select: { name: true } },
        recordedByUser: { select: { name: true } },
        approvedByUser: { select: { name: true } },
      },
      orderBy: { date: "desc" },
    });
    return NextResponse.json({
      entries: rows.map((r) => ({
        id: r.id,
        employeeId: r.employeeId,
        employeeName: r.employee.name,
        date: r.date.toISOString().slice(0, 10),
        type: r.type,
        amount: Number(r.amount),
        note: r.note,
        recordedByName: r.recordedByUser.name,
        approvedByName: r.approvedByUser?.name ?? null,
        approvedAt: r.approvedAt,
      })),
    });
  }

  // factory-adjustments
  const rows = await prisma.factoryPayrollAdjustment.findMany({
    where: { date: { gte: start, lte: end } },
    include: {
      employee: { select: { name: true } },
      recordedByUser: { select: { name: true } },
      approvedByUser: { select: { name: true } },
    },
    orderBy: { date: "desc" },
  });
  return NextResponse.json({
    entries: rows.map((r) => ({
      id: r.id,
      employeeId: r.employeeId,
      employeeName: r.employee.name,
      date: r.date.toISOString().slice(0, 10),
      type: r.type,
      amount: Number(r.amount),
      note: r.note,
      recordedByName: r.recordedByUser.name,
      approvedByName: r.approvedByUser?.name ?? null,
      approvedAt: r.approvedAt,
    })),
  });
}

export async function POST(req: NextRequest, { params }: { params: { kind: string } }) {
  const staff = await requirePermission("payroll.entryApproval.approve");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });
  if (!isKind(params.kind)) return NextResponse.json({ error: "ไม่ถูกต้อง" }, { status: 400 });

  const start = parseDate(req.nextUrl.searchParams.get("start"));
  const end = parseDate(req.nextUrl.searchParams.get("end"));
  if (!start || !end) return NextResponse.json({ error: "กรุณาระบุวันที่เริ่ม-สิ้นสุด (YYYY-MM-DD)" }, { status: 400 });

  const data = { approvedByUserId: staff.accountId, approvedAt: new Date() };
  const where = { date: { gte: start, lte: end }, approvedAt: null };

  let count = 0;
  if (params.kind === "schedule") {
    count = (await prisma.dailyShiftOverride.updateMany({ where, data })).count;
  } else if (params.kind === "branch-adjustments") {
    count = (await prisma.branchPayrollAdjustment.updateMany({ where, data })).count;
  } else {
    count = (await prisma.factoryPayrollAdjustment.updateMany({ where, data })).count;
  }

  return NextResponse.json({ ok: true, approvedCount: count });
}
