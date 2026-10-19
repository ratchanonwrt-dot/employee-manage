import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import type { PayrollPeriodType } from "@prisma/client";
import { isFinalPeriodClosed } from "@/lib/monthlyTaxOverride";

type Category = "branch" | "factory" | "office" | "other";

const CATEGORY_BY_PERIOD_TYPE: Record<PayrollPeriodType, Exclude<Category, "other">> = {
  BRANCH_PERIOD_1: "branch",
  BRANCH_PERIOD_2: "branch",
  PART_TIME_WEEKLY: "branch",
  FACTORY_PERIOD_1: "factory",
  FACTORY_PERIOD_2: "factory",
  OFFICE_MONTHLY: "office",
};

interface MonthFigures {
  pndOneAmount: number;
  withholdingTaxAmount: number;
  socialSecurityBase: number;
  socialSecurityContribution: number;
  name: string;
}

function entryKeyOf(category: Category, employeeId: string, month: number) {
  return `${category}:${employeeId}:${month}`;
}

/** Every income type this period, for ภงด.1's "เงินได้ทั้งสิ้น" — never touches a
 * deduction field (including the "เงินเบิก"/advance figure bundled into
 * adjustmentDeduction), so there's nothing to exclude: only income fields are
 * ever summed there. The other three figures are read straight off the frozen
 * payroll run line — they're already the real withheld/contributed amounts,
 * nothing to derive. */
function addRun(
  map: Map<string, MonthFigures>,
  category: Category,
  employeeId: string,
  month: number,
  name: string,
  pndOne: number,
  withholdingTax: number,
  basePay: number,
  socialSecurityContribution: number,
  socialSecurityWage: number | null
) {
  const key = entryKeyOf(category, employeeId, month);
  const cur = map.get(key) ?? { pndOneAmount: 0, withholdingTaxAmount: 0, socialSecurityBase: 0, socialSecurityContribution: 0, name };
  cur.pndOneAmount += pndOne;
  cur.withholdingTaxAmount += withholdingTax;
  // Automatic months: งวด 1 stores its own half-month wage, the month-end line the
  // whole month's wage — so the month's base is the largest one, never their sum.
  if (socialSecurityWage != null) cur.socialSecurityBase = Math.max(cur.socialSecurityBase, socialSecurityWage);
  else cur.socialSecurityBase += basePay;
  cur.socialSecurityContribution += socialSecurityContribution;
  map.set(key, cur);
}

// ฐานค่าจ้างประกันสังคม: เดือนที่คิดอัตโนมัติใช้ค่าจ้างที่บันทึกไว้ตอนปิดรอบ (ตรงกับยอดที่หักจริง);
// เดือนเก่า (null) ใช้ basePay รวมทุกงวดแบบเดิม — ดู addRun.
function ssWageOf(l: { socialSecurityWage: unknown }): number | null {
  return l.socialSecurityWage != null ? Number(l.socialSecurityWage) : null;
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
        addRun(computed, category, l.employeeId, month, l.employeeName, pndOne, Number(l.withholdingTax), Number(l.basePay), Number(l.socialSecurityDeduction), ssWageOf(l));
      }
    } else if (category === "factory") {
      for (const l of run.factoryLines) {
        const basePay = Number(l.basePay);
        const pndOne = basePay + Number(l.otPay) + Number(l.holidayPay);
        addRun(computed, category, l.employeeId, month, l.employeeName, pndOne, Number(l.withholdingTax), Number(l.basePay), Number(l.socialSecurityDeduction), ssWageOf(l));
      }
    } else {
      for (const l of run.officeLines) {
        const basePay = Number(l.basePay);
        const pndOne = basePay + Number(l.otPay) + Number(l.holidayPay) + Number(l.transportPay) + Number(l.otherIncomeAmount) + Number(l.tiktokCommission);
        addRun(computed, category, l.employeeId, month, l.employeeName, pndOne, Number(l.withholdingTax), Number(l.basePay), Number(l.socialSecurityDeduction), ssWageOf(l));
      }
    }
  }

  return computed;
}

async function loadAllEmployees() {
  const [branch, factory, office] = await Promise.all([
    prisma.employee.findMany({ select: { id: true, name: true, isActive: true, employeeType: true } }),
    prisma.factoryEmployee.findMany({ select: { id: true, name: true, isActive: true } }),
    prisma.officeEmployee.findMany({ select: { id: true, name: true, isActive: true } }),
  ]);
  // `category` is the storage value (matches AccountingMonthlyEntry.employeeCategory);
  // `group` is purely a UI grouping so Part-time — a branch employeeType, not its own
  // category — still gets its own picker tab instead of being buried in "สาขา".
  return [
    ...branch.map((e) => ({ category: "branch" as const, group: e.employeeType === "PART_TIME" ? ("parttime" as const) : ("branch" as const), employeeId: e.id, name: e.name, isActive: e.isActive })),
    ...factory.map((e) => ({ category: "factory" as const, group: "factory" as const, employeeId: e.id, name: e.name, isActive: e.isActive })),
    ...office.map((e) => ({ category: "office" as const, group: "office" as const, employeeId: e.id, name: e.name, isActive: e.isActive })),
  ];
}

export async function GET(req: NextRequest) {
  const staff = await requirePermission("report.accountingMonthly.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const year = Number(req.nextUrl.searchParams.get("year")) || new Date().getUTCFullYear();
  const month = Number(req.nextUrl.searchParams.get("month")) || new Date().getUTCMonth() + 1;
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return NextResponse.json({ error: "year ไม่ถูกต้อง" }, { status: 400 });
  if (!Number.isInteger(month) || month < 1 || month > 12) return NextResponse.json({ error: "month ไม่ถูกต้อง" }, { status: 400 });

  const [computed, manualEntries, allEmployees, overrides, branchClosed, factoryClosed, officeClosed] = await Promise.all([
    computeYear(year),
    prisma.accountingMonthlyEntry.findMany({ where: { year, month } }),
    loadAllEmployees(),
    prisma.monthlyTaxOverride.findMany({ where: { year, month } }),
    isFinalPeriodClosed("branch", year, month),
    isFinalPeriodClosed("factory", year, month),
    isFinalPeriodClosed("office", year, month),
  ]);
  const overrideByKey = new Map(overrides.map((o) => [`${o.employeeCategory}:${o.employeeId}`, { amount: Number(o.withholdingTax), note: o.note }]));

  // Nothing auto-populates — a row only appears here once it actually has data
  // (computed from a real closed payroll run, or manually added), so a long list
  // of currently-active people who simply have no catch-up needed this month
  // never clutters a historical month. Use "เพิ่มพนักงาน" to add anyone else.
  const rows: {
    category: Category;
    employeeId: string;
    name: string;
    pndOneAmount: number;
    withholdingTaxAmount: number;
    socialSecurityBase: number;
    socialSecurityContribution: number;
    // "override" = ยังไม่มีรอบที่ปิดในเดือนนี้ แต่ HR ตั้งภาษีไว้แล้ว (จะหักตอนปิดรอบ)
    source: "computed" | "manual" | "override";
    taxOverride: number | null;
    taxOverrideNote: string | null;
  }[] = [];
  const seen = new Set<string>();
  for (const [key, v] of computed) {
    const [category, employeeId, m] = key.split(":");
    if (Number(m) !== month) continue;
    rows.push({
      category: category as Category,
      employeeId,
      name: v.name,
      pndOneAmount: v.pndOneAmount,
      withholdingTaxAmount: v.withholdingTaxAmount,
      // ค่าจ้างที่จ่ายจริงของประกันสังคมมีความหมายเฉพาะคนที่เป็นผู้ประกันตน (มีเงินสมทบ) — คนที่ไม่ได้
      // หักประกันสังคมเลยทั้งเดือนต้องไม่โผล่ในแบบ สปส. แม้จะมีเงินเดือน (ยังอยู่ในภงด.1 ตามปกติ).
      // ใช้ยอดรวมทั้งเดือน ไม่ใช่รายงวด: งวด 2 อาจหัก 0 เพราะงวด 1 เต็มเพดาน 875 ไปแล้ว.
      socialSecurityBase: v.socialSecurityContribution > 0 ? v.socialSecurityBase : 0,
      socialSecurityContribution: v.socialSecurityContribution,
      source: "computed",
      taxOverride: overrideByKey.get(`${category}:${employeeId}`)?.amount ?? null,
      taxOverrideNote: overrideByKey.get(`${category}:${employeeId}`)?.note ?? null,
    });
    seen.add(`${category}:${employeeId}`);
  }
  for (const m of manualEntries) {
    const key = `${m.employeeCategory}:${m.employeeId}`;
    if (seen.has(key)) continue; // computed always wins if somehow both exist
    rows.push({
      category: m.employeeCategory as Category,
      employeeId: m.employeeId,
      name: m.employeeName,
      pndOneAmount: Number(m.pndOneAmount),
      withholdingTaxAmount: Number(m.withholdingTaxAmount),
      socialSecurityBase: Number(m.socialSecurityBase),
      socialSecurityContribution: Number(m.socialSecurityContribution),
      source: "manual",
      taxOverride: null,
      taxOverrideNote: null,
    });
    seen.add(key);
  }
  for (const o of overrides) {
    const key = `${o.employeeCategory}:${o.employeeId}`;
    if (seen.has(key)) continue;
    rows.push({
      category: o.employeeCategory as Category,
      employeeId: o.employeeId,
      name: o.employeeName,
      pndOneAmount: 0,
      withholdingTaxAmount: 0,
      socialSecurityBase: 0,
      socialSecurityContribution: 0,
      source: "override",
      taxOverride: Number(o.withholdingTax),
      taxOverrideNote: o.note,
    });
    seen.add(key);
  }
  rows.sort((a, b) => a.name.localeCompare(b.name, "th"));

  // Only offer people not already shown this month in the "add employee" picker.
  const pickerEmployees = allEmployees.filter((e) => !seen.has(`${e.category}:${e.employeeId}`));

  // หมวดไหนปิดรอบสุดท้ายของเดือนแล้ว — หน้าจอใช้ล็อกปุ่มปรับภาษี (ต้องยกเลิกการปิดรอบก่อน)
  const finalClosed = { branch: branchClosed, factory: factoryClosed, office: officeClosed };
  return NextResponse.json({ year, month, rows, pickerEmployees, finalClosed });
}

const postSchema = z.object({
  employeeCategory: z.enum(["branch", "factory", "office", "other"]),
  employeeId: z.string().min(1),
  employeeName: z.string().min(1),
  year: z.number().int(),
  month: z.number().int().min(1).max(12),
  pndOneAmount: z.number().min(0),
  withholdingTaxAmount: z.number().min(0),
  socialSecurityBase: z.number().min(0),
  socialSecurityContribution: z.number().min(0),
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
  if (employeeCategory !== "other") {
    const computed = await computeYear(year);
    if (computed.has(entryKeyOf(employeeCategory, employeeId, month))) {
      return NextResponse.json({ error: "เดือนนี้มีข้อมูลจากการปิดรอบเงินเดือนจริงแล้ว ไม่สามารถกรอกเองได้" }, { status: 409 });
    }
  }

  const entry = await prisma.accountingMonthlyEntry.upsert({
    where: { employeeCategory_employeeId_year_month: { employeeCategory, employeeId, year, month } },
    create: {
      employeeCategory,
      employeeId,
      employeeName: parsed.data.employeeName,
      year,
      month,
      pndOneAmount: parsed.data.pndOneAmount,
      withholdingTaxAmount: parsed.data.withholdingTaxAmount,
      socialSecurityBase: parsed.data.socialSecurityBase,
      socialSecurityContribution: parsed.data.socialSecurityContribution,
      enteredByUserId: staff.accountId,
    },
    update: {
      employeeName: parsed.data.employeeName,
      pndOneAmount: parsed.data.pndOneAmount,
      withholdingTaxAmount: parsed.data.withholdingTaxAmount,
      socialSecurityBase: parsed.data.socialSecurityBase,
      socialSecurityContribution: parsed.data.socialSecurityContribution,
      enteredByUserId: staff.accountId,
    },
  });

  return NextResponse.json({ ok: true, entry });
}

const deleteSchema = z.object({
  employeeCategory: z.enum(["branch", "factory", "office", "other"]),
  employeeId: z.string().min(1),
  year: z.number().int(),
  month: z.number().int().min(1).max(12),
});

export async function DELETE(req: NextRequest) {
  const staff = await requirePermission("report.accountingMonthly.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  await prisma.accountingMonthlyEntry
    .delete({ where: { employeeCategory_employeeId_year_month: parsed.data } })
    .catch(() => null); // already gone — fine, DELETE is idempotent

  return NextResponse.json({ ok: true });
}
