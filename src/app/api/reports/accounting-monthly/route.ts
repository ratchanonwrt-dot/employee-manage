import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import type { PayrollPeriodType } from "@prisma/client";

type Category = "branch" | "factory" | "office";

const CATEGORY_BY_PERIOD_TYPE: Record<PayrollPeriodType, Category> = {
  BRANCH_PERIOD_1: "branch",
  BRANCH_PERIOD_2: "branch",
  PART_TIME_WEEKLY: "branch",
  FACTORY_PERIOD_1: "factory",
  FACTORY_PERIOD_2: "factory",
  OFFICE_MONTHLY: "office",
};

interface MonthFigures {
  pndOneAmount: number;
  socialSecurityBase: number;
}

function monthKeyOf(category: Category, employeeId: string, month: number) {
  return `${category}:${employeeId}:${month}`;
}

/** Every income type this period, for ภงด.1 — never touches a deduction field
 * (including the "เงินเบิก"/advance figure bundled into adjustmentDeduction), so
 * there's nothing to exclude: only income fields are ever summed here. Social
 * security's base is just basePay, uniformly across categories. */
function addRun(map: Map<string, MonthFigures>, category: Category, employeeId: string, month: number, pndOne: number, basePay: number) {
  const key = monthKeyOf(category, employeeId, month);
  const cur = map.get(key) ?? { pndOneAmount: 0, socialSecurityBase: 0 };
  cur.pndOneAmount += pndOne;
  cur.socialSecurityBase += basePay;
  map.set(key, cur);
}

async function computeYear(year: number) {
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year, 11, 31));

  const runs = await prisma.payrollRun.findMany({
    where: { periodStart: { gte: yearStart, lte: yearEnd } },
    include: { lines: true, factoryLines: true, officeLines: true },
  });

  const computed = new Map<string, MonthFigures>();
  for (const run of runs) {
    const category = CATEGORY_BY_PERIOD_TYPE[run.periodType];
    const month = run.periodStart.getUTCMonth() + 1;
    if (category === "branch") {
      for (const l of run.lines) {
        const basePay = Number(l.basePay);
        const pndOne = basePay + Number(l.otPay) + Number(l.holidayPay) + Number(l.transportTotal) + Number(l.otherIncomeAmount);
        addRun(computed, category, l.employeeId, month, pndOne, basePay);
      }
    } else if (category === "factory") {
      for (const l of run.factoryLines) {
        const basePay = Number(l.basePay);
        const pndOne = basePay + Number(l.otPay) + Number(l.holidayPay);
        addRun(computed, category, l.employeeId, month, pndOne, basePay);
      }
    } else {
      for (const l of run.officeLines) {
        const basePay = Number(l.basePay);
        const pndOne = basePay + Number(l.otPay);
        addRun(computed, category, l.employeeId, month, pndOne, basePay);
      }
    }
  }

  return computed;
}

export async function GET(req: NextRequest) {
  const staff = await requirePermission("report.accountingMonthly.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const yearParam = req.nextUrl.searchParams.get("year");
  const year = yearParam ? Number(yearParam) : new Date().getUTCFullYear();
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return NextResponse.json({ error: "year ไม่ถูกต้อง" }, { status: 400 });

  const [computed, manualEntries, branchEmployees, factoryEmployees, officeEmployees] = await Promise.all([
    computeYear(year),
    prisma.accountingMonthlyEntry.findMany({ where: { year } }),
    prisma.employee.findMany({ select: { id: true, name: true, isActive: true } }),
    prisma.factoryEmployee.findMany({ select: { id: true, name: true, isActive: true } }),
    prisma.officeEmployee.findMany({ select: { id: true, name: true, isActive: true } }),
  ]);

  const manual = new Map<string, MonthFigures>();
  for (const m of manualEntries) {
    manual.set(monthKeyOf(m.employeeCategory as Category, m.employeeId, m.month), {
      pndOneAmount: Number(m.pndOneAmount),
      socialSecurityBase: Number(m.socialSecurityBase),
    });
  }

  // Roster = active employees (so a new hire can be pre-populated for catch-up
  // entry before any payroll run or manual row exists) union anyone who already
  // has computed or manually-entered data this year (so a resigned employee's
  // earlier months still show up).
  const rosterIds = new Map<Category, Map<string, { name: string; isActive: boolean }>>([
    ["branch", new Map()],
    ["factory", new Map()],
    ["office", new Map()],
  ]);
  for (const e of branchEmployees) if (e.isActive) rosterIds.get("branch")!.set(e.id, { name: e.name, isActive: e.isActive });
  for (const e of factoryEmployees) if (e.isActive) rosterIds.get("factory")!.set(e.id, { name: e.name, isActive: e.isActive });
  for (const e of officeEmployees) if (e.isActive) rosterIds.get("office")!.set(e.id, { name: e.name, isActive: e.isActive });
  const nameById = {
    branch: new Map(branchEmployees.map((e) => [e.id, e])),
    factory: new Map(factoryEmployees.map((e) => [e.id, e])),
    office: new Map(officeEmployees.map((e) => [e.id, e])),
  };
  for (const key of [...computed.keys(), ...manual.keys()]) {
    const [category, employeeId] = key.split(":") as [Category, string];
    if (!rosterIds.get(category)!.has(employeeId)) {
      const e = nameById[category].get(employeeId);
      if (e) rosterIds.get(category)!.set(employeeId, { name: e.name, isActive: e.isActive });
    }
  }

  const employees = (["branch", "factory", "office"] as const).flatMap((category) =>
    Array.from(rosterIds.get(category)!.entries()).map(([employeeId, { name, isActive }]) => {
      const months: Record<number, MonthFigures & { source: "computed" | "manual" | "none" }> = {};
      for (let month = 1; month <= 12; month++) {
        const key = monthKeyOf(category, employeeId, month);
        const c = computed.get(key);
        const m = manual.get(key);
        if (c) months[month] = { ...c, source: "computed" };
        else if (m) months[month] = { ...m, source: "manual" };
        else months[month] = { pndOneAmount: 0, socialSecurityBase: 0, source: "none" };
      }
      return { category, employeeId, name, isActive, months };
    })
  );
  const CATEGORY_ORDER: Record<Category, number> = { branch: 0, factory: 1, office: 2 };
  employees.sort((a, b) => CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category] || a.name.localeCompare(b.name, "th"));

  return NextResponse.json({ year, employees });
}

const postSchema = z.object({
  employeeCategory: z.enum(["branch", "factory", "office"]),
  employeeId: z.string(),
  year: z.number().int(),
  month: z.number().int().min(1).max(12),
  pndOneAmount: z.number().min(0),
  socialSecurityBase: z.number().min(0),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("report.accountingMonthly.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const { employeeCategory, employeeId, year, month } = parsed.data;

  // A month this employee already has real closed-payroll data for is never
  // manually editable — the computed figure always wins in the report, so a
  // manual row here would just be silently ignored (or worse, misread as real).
  const computed = await computeYear(year);
  if (computed.has(monthKeyOf(employeeCategory, employeeId, month))) {
    return NextResponse.json({ error: "เดือนนี้มีข้อมูลจากการปิดรอบเงินเดือนจริงแล้ว ไม่สามารถกรอกเองได้" }, { status: 409 });
  }

  const entry = await prisma.accountingMonthlyEntry.upsert({
    where: { employeeCategory_employeeId_year_month: { employeeCategory, employeeId, year, month } },
    create: {
      employeeCategory,
      employeeId,
      year,
      month,
      pndOneAmount: parsed.data.pndOneAmount,
      socialSecurityBase: parsed.data.socialSecurityBase,
      enteredByUserId: staff.accountId,
    },
    update: {
      pndOneAmount: parsed.data.pndOneAmount,
      socialSecurityBase: parsed.data.socialSecurityBase,
      enteredByUserId: staff.accountId,
    },
  });

  return NextResponse.json({ ok: true, entry });
}
