import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { datesOfMonth, dateKey, resolveForDate } from "@/lib/shiftCoverage";
import type { Weekday, ShiftStatus } from "@prisma/client";

export async function GET(req: NextRequest) {
  const staff = await requireStaff(["SUPER_ADMIN", "BRANCH_MANAGER"]);
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const month = req.nextUrl.searchParams.get("month");
  if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return NextResponse.json({ error: "เดือนไม่ถูกต้อง (YYYY-MM)" }, { status: 400 });
  }

  const dates = datesOfMonth(month);
  const first = dates[0];
  const last = dates[dates.length - 1];

  const [staffList, branches, assignments, overrides] = await Promise.all([
    prisma.employee.findMany({
      where: staff.role === "BRANCH_MANAGER" ? { branchId: staff.branchId ?? undefined, isActive: true } : { isActive: true },
      select: { id: true, name: true, employeeType: true },
      orderBy: [{ employeeType: "asc" }, { name: "asc" }],
    }),
    prisma.branch.findMany({ where: { isActive: true } }),
    prisma.weeklyShiftAssignment.findMany(),
    prisma.dailyShiftOverride.findMany({ where: { date: { gte: first, lte: last } } }),
  ]);

  const weeklyByStaff = new Map<string, Partial<Record<Weekday, { status: ShiftStatus; branchId: string | null }>>>();
  for (const a of assignments) {
    const m = weeklyByStaff.get(a.employeeId) ?? {};
    m[a.day] = { status: a.status, branchId: a.branchId };
    weeklyByStaff.set(a.employeeId, m);
  }
  const overrideByKey = new Map(overrides.map((o) => [`${o.employeeId}:${dateKey(o.date)}`, o]));
  const branchById = new Map(branches.map((b) => [b.id, b]));

  const summary = staffList.map((s) => {
    const weekly = weeklyByStaff.get(s.id) ?? {};
    const branchDays = new Map<string, number>();
    let workDays = 0;
    let offDays = 0;
    let availableDays = 0;
    let transportTotal = 0;

    for (const d of dates) {
      const override = overrideByKey.get(`${s.id}:${dateKey(d)}`) ?? null;
      const r = resolveForDate(d, weekly, override);
      if (r.status === "WORKING" && r.branchId) {
        workDays++;
        const branch = branchById.get(r.branchId);
        const name = branch?.name ?? "ไม่ทราบสาขา";
        branchDays.set(name, (branchDays.get(name) ?? 0) + 1);
        if (s.employeeType === "ROTATING" && branch?.transportPerTrip != null) {
          transportTotal += Number(branch.transportPerTrip) * 2;
        }
      } else if (r.status === "OFF") {
        offDays++;
      } else if (r.status === "AVAILABLE") {
        availableDays++;
      }
    }

    return {
      id: s.id,
      name: s.name,
      employeeType: s.employeeType,
      branches: Array.from(branchDays.entries())
        .map(([name, days]) => ({ name, days }))
        .sort((a, b) => b.days - a.days),
      workDays,
      offDays,
      availableDays,
      transportTotal,
    };
  });

  return NextResponse.json({ month, summary });
}
