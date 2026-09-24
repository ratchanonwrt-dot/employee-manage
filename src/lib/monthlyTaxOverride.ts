import type { PayrollPeriodType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { derivePeriodDates } from "@/lib/payrollCalc";

export type TaxOverrideCategory = "branch" | "factory" | "office";

// รอบสุดท้ายของเดือนของแต่ละหมวด — ที่ที่ภาษีที่ตั้งเองถูกหักจริง. ถ้ารอบนี้ปิดแล้ว ตัวเลขถูกแช่แข็ง
// (จ่าย/โอนไปแล้ว) การตั้งหรือแก้ภาษีจะทำให้ยอดยื่นกับยอดที่หักจริงไม่ตรงกัน จึงต้องยกเลิกการปิดรอบก่อน.
const FINAL_PERIOD: Record<TaxOverrideCategory, PayrollPeriodType> = {
  branch: "BRANCH_PERIOD_2",
  factory: "FACTORY_PERIOD_2",
  office: "OFFICE_MONTHLY",
};

function monthKey(year: number, month: number) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** employeeId -> ภาษีทั้งเดือนที่ HR ตั้งเองในหน้าภงด.1 (ใช้ตอนคำนวณเงินเดือน). */
export async function loadTaxOverrides(category: TaxOverrideCategory, month: string): Promise<Map<string, number>> {
  const [y, m] = month.split("-").map(Number);
  const rows = await prisma.monthlyTaxOverride.findMany({
    where: { employeeCategory: category, year: y, month: m },
    select: { employeeId: true, withholdingTax: true },
  });
  return new Map(rows.map((r) => [r.employeeId, Number(r.withholdingTax)]));
}

/** employeeId -> ภาษีที่งวด 1 ของเดือนหักไปจริง (จากบรรทัดที่ปิดรอบแล้ว) — ว่างถ้างวด 1 ยังไม่ปิด
 * ซึ่งกรณีนั้นงวด 1 จะไม่หักภาษีเลยอยู่แล้วเมื่อมีการตั้งภาษีเอง. */
export async function loadPeriod1Withholding(kind: "branch" | "factory", month: string): Promise<Map<string, number>> {
  const [y, m] = month.split("-").map(Number);
  const periodStart = new Date(Date.UTC(y, m - 1, 1));
  const map = new Map<string, number>();
  if (kind === "branch") {
    const run = await prisma.payrollRun.findUnique({
      where: { periodType_periodStart: { periodType: "BRANCH_PERIOD_1", periodStart } },
      select: { lines: { select: { employeeId: true, withholdingTax: true } } },
    });
    for (const l of run?.lines ?? []) map.set(l.employeeId, Number(l.withholdingTax));
  } else {
    const run = await prisma.payrollRun.findUnique({
      where: { periodType_periodStart: { periodType: "FACTORY_PERIOD_1", periodStart } },
      select: { factoryLines: { select: { employeeId: true, withholdingTax: true } } },
    });
    for (const l of run?.factoryLines ?? []) map.set(l.employeeId, Number(l.withholdingTax));
  }
  return map;
}

/** รอบสุดท้ายของเดือนนี้ (ที่ภาษีที่ตั้งเองจะถูกหัก) ปิดไปแล้วหรือยัง. */
export async function isFinalPeriodClosed(category: TaxOverrideCategory, year: number, month: number): Promise<boolean> {
  const periodType = FINAL_PERIOD[category];
  const { periodStart } = derivePeriodDates(periodType, { month: monthKey(year, month) });
  const run = await prisma.payrollRun.findUnique({
    where: { periodType_periodStart: { periodType, periodStart } },
    select: { id: true },
  });
  return run != null;
}
