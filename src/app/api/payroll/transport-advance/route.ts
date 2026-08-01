import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { datesOfMonth } from "@/lib/shiftCoverage";
import { estimateTransportAdvance, type WeeklyPatternMap } from "@/lib/payrollCalc";
import type { Weekday, ShiftStatus, ShiftLength } from "@prisma/client";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(req: NextRequest) {
  const staff = await requirePermission("report.payroll.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const month = req.nextUrl.searchParams.get("month") ?? "";
  if (!MONTH_RE.test(month)) return NextResponse.json({ error: "กรุณาระบุเดือน (YYYY-MM)" }, { status: 400 });

  const [staffList, branches, assignments] = await Promise.all([
    prisma.employee.findMany({
      where: { isActive: true, employeeType: "ROTATING" },
      select: { id: true, name: true, employeeType: true, salary: true, roomId: true },
      orderBy: { name: "asc" },
    }),
    prisma.branch.findMany({ where: { isActive: true } }),
    prisma.weeklyShiftAssignment.findMany(),
  ]);

  const weeklyByStaff: WeeklyPatternMap = new Map();
  for (const a of assignments) {
    const m = weeklyByStaff.get(a.employeeId) ?? {};
    m[a.day as Weekday] = { status: a.status as ShiftStatus, branchId: a.branchId, shiftLength: a.shiftLength as ShiftLength };
    weeklyByStaff.set(a.employeeId, m);
  }
  const branchById = new Map(branches.map((b) => [b.id, { id: b.id, transportPerTrip: b.transportPerTrip != null ? Number(b.transportPerTrip) : null }]));
  const staffInputs = staffList.map((s) => ({ id: s.id, name: s.name, employeeType: s.employeeType, salary: s.salary != null ? Number(s.salary) : 0, roomId: s.roomId }));

  const amounts = estimateTransportAdvance({ targetMonthDates: datesOfMonth(month), staffList: staffInputs, weeklyByStaff, branchById });

  const rows = staffList
    .filter((s) => amounts.has(s.id))
    .map((s) => ({ id: s.id, name: s.name, transportAdvance: amounts.get(s.id)! }));
  const total = rows.reduce((sum, r) => sum + r.transportAdvance, 0);

  return NextResponse.json({ month, rows, total: Math.round(total * 100) / 100 });
}
