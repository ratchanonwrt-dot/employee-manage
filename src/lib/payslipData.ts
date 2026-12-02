import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { splitPayrollDeductions } from "@/lib/payrollDeductionDisplay";

export interface LineItem {
  label: string;
  amount: number;
  sign: "+" | "-";
}

export interface SlipData {
  employeeId: string;
  employeeName: string;
  bankAccountNumber: string | null;
  nationalId: string | null;
  address: string | null;
  branchOrPosition: string | null;
  items: LineItem[];
  totalPay: number;
}

export const PERIOD_LABEL: Record<string, string> = {
  BRANCH_PERIOD_1: "งวดที่ 1 (1-15)",
  BRANCH_PERIOD_2: "งวดที่ 2 (16-สิ้นเดือน)",
  PART_TIME_WEEKLY: "รายสัปดาห์",
  FACTORY_PERIOD_1: "งวดที่ 1 (1-15)",
  FACTORY_PERIOD_2: "งวดที่ 2 (16-สิ้นเดือน)",
  OFFICE_MONTHLY: "รายเดือน",
};

export async function loadPayrollRunForPayslips(runId: string) {
  return prisma.payrollRun.findUnique({
    where: { id: runId },
    include: {
      lines: {
        include: {
          employee: {
            select: { nationalId: true, address: true, bankAccountNumber: true, branch: { select: { name: true } } },
          },
        },
      },
      factoryLines: { include: { employee: { select: { position: true, nationalId: true, address: true, bankAccountNumber: true } } } },
      officeLines: { include: { employee: { select: { position: true, nationalId: true, address: true, bankAccountNumber: true } } } },
    },
  });
}

type PayrollRunForPayslips = NonNullable<Awaited<ReturnType<typeof loadPayrollRunForPayslips>>>;

/** employeeId -> เบิกเงินล่วงหน้า deducted in this run. Office and newer branch/factory
 * lines carry it frozen; lines closed before advanceAmount existed fall back to
 * the ADVANCE ledger entries dated inside the run's range — the same entries the
 * period deducted (non-OT ledger rows always count in the period they're dated in). */
type FrozenAdvanceLine = { employeeId: string; advanceAmount?: Prisma.Decimal | number | null };

// รับเฉพาะข้อมูลที่ใช้แยกยอด เพื่อให้หน้าเงินเดือนอ่านยอดเดียวกับสลิปโดยไม่ต้องโหลดข้อมูลส่วนตัวเพิ่ม
export async function loadRunAdvances(run: {
  periodStart: Date;
  periodEnd: Date;
  officeLines?: FrozenAdvanceLine[];
  lines?: FrozenAdvanceLine[];
  factoryLines?: FrozenAdvanceLine[];
}): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  for (const l of run.officeLines ?? []) map.set(l.employeeId, Number(l.advanceAmount ?? 0));
  const branchLines = run.lines ?? [];
  const factoryLines = run.factoryLines ?? [];
  for (const l of branchLines) if (l.advanceAmount != null) map.set(l.employeeId, Number(l.advanceAmount));
  for (const l of factoryLines) if (l.advanceAmount != null) map.set(l.employeeId, Number(l.advanceAmount));

  const range = { gte: run.periodStart, lte: run.periodEnd };
  const missingBranch = branchLines.filter((l) => l.advanceAmount == null).map((l) => l.employeeId);
  const missingFactory = factoryLines.filter((l) => l.advanceAmount == null).map((l) => l.employeeId);
  const [b, f] = await Promise.all([
    missingBranch.length
      ? prisma.branchPayrollAdjustment.groupBy({ by: ["employeeId"], where: { type: "ADVANCE", date: range, employeeId: { in: missingBranch } }, _sum: { amount: true } })
      : [],
    missingFactory.length
      ? prisma.factoryPayrollAdjustment.groupBy({ by: ["employeeId"], where: { type: "ADVANCE", date: range, employeeId: { in: missingFactory } }, _sum: { amount: true } })
      : [],
  ]);
  for (const g of [...b, ...f]) map.set(g.employeeId, Number(g._sum.amount ?? 0));
  return map;
}

/** Pushes the deduction ledger total as two items: เบิกเงินล่วงหน้า on its own, and
 * whatever's left (ขาด/ลา/สาย/อื่นๆ). Never lets the advance exceed the total. */
function pushDeductions(items: LineItem[], adjustmentDeduction: number, advance: number, otherLabel: string, showBreakdown = false) {
  const { advanceAmount, otherDeduction } = splitPayrollDeductions(adjustmentDeduction, advance);
  if (advanceAmount !== 0 || showBreakdown) items.push({ label: ADVANCE_LABEL, amount: advanceAmount, sign: "-" });
  if (otherDeduction !== 0 || showBreakdown) items.push({ label: otherLabel, amount: otherDeduction, sign: "-" });
}

export const ADVANCE_LABEL = "เบิกเงินล่วงหน้า";

/** Normalizes a closed PayrollRun's frozen per-category lines (branch/PT, factory,
 * office) into one shared slip shape — each category has a different column set, so
 * fields the underlying model doesn't have are simply absent from that slip. */
export function buildPayslipData(run: PayrollRunForPayslips, advances: Map<string, number> = new Map()): SlipData[] {
  if (run.periodType === "BRANCH_PERIOD_1" || run.periodType === "BRANCH_PERIOD_2" || run.periodType === "PART_TIME_WEEKLY") {
    return run.lines.map((l) => {
      const items: LineItem[] = [];
      const basePay = Number(l.basePay);
      const otPay = Number(l.otPay);
      const holidayPay = Number(l.holidayPay);
      const transportPay = Number(l.transportTotal);
      const otherIncome = Number(l.otherIncomeAmount);
      const adjustmentDeduction = Number(l.adjustmentDeduction);
      const utilityDeduction = Number(l.utilityDeduction);
      const ss = Number(l.socialSecurityDeduction);
      const wht = Number(l.withholdingTax);
      if (basePay !== 0) items.push({ label: "เงินเดือน/ค่าแรงพื้นฐาน", amount: basePay, sign: "+" });
      if (otPay !== 0) items.push({ label: "ค่า OT", amount: otPay, sign: "+" });
      if (holidayPay !== 0) items.push({ label: "ค่าทำงานวันหยุด", amount: holidayPay, sign: "+" });
      if (transportPay !== 0) items.push({ label: "ค่ารถ", amount: transportPay, sign: "+" });
      if (otherIncome !== 0) items.push({ label: "เงินได้อื่นๆ", amount: otherIncome, sign: "+" });
      pushDeductions(items, adjustmentDeduction, advances.get(l.employeeId) ?? 0, "หัก ขาด/ลา/สาย/อื่นๆ");
      if (utilityDeduction !== 0) items.push({ label: "ค่าน้ำค่าไฟ", amount: utilityDeduction, sign: "-" });
      if (ss !== 0) items.push({ label: "ประกันสังคม", amount: ss, sign: "-" });
      if (wht !== 0) items.push({ label: "ภาษีหัก ณ ที่จ่าย", amount: wht, sign: "-" });
      return {
        employeeId: l.employeeId,
        employeeName: l.employeeName,
        bankAccountNumber: l.employee.bankAccountNumber,
        nationalId: l.employee.nationalId,
        address: l.employee.address,
        branchOrPosition: l.employee.branch?.name ?? null,
        items,
        totalPay: Number(l.totalPay),
      };
    });
  }

  if (run.periodType === "FACTORY_PERIOD_1" || run.periodType === "FACTORY_PERIOD_2") {
    return run.factoryLines.map((l) => {
      const items: LineItem[] = [];
      const basePay = Number(l.basePay);
      const otPay = Number(l.otPay);
      const holidayPay = Number(l.holidayPay);
      const transportPay = Number(l.transportPay);
      const otherIncome = Number(l.otherIncomeAmount);
      const adjustmentDeduction = Number(l.adjustmentDeduction);
      const utilityDeduction = Number(l.utilityDeduction);
      const ss = Number(l.socialSecurityDeduction);
      const wht = Number(l.withholdingTax);
      if (basePay !== 0) items.push({ label: "เงินเดือนพื้นฐาน", amount: basePay, sign: "+" });
      if (otPay !== 0) items.push({ label: "ค่า OT", amount: otPay, sign: "+" });
      if (holidayPay !== 0) items.push({ label: "ค่าทำงานวันหยุด", amount: holidayPay, sign: "+" });
      if (transportPay !== 0) items.push({ label: "ค่ารถ", amount: transportPay, sign: "+" });
      if (otherIncome !== 0) items.push({ label: "เงินได้อื่นๆ", amount: otherIncome, sign: "+" });
      // รอบที่ปิดแล้วใช้ยอดที่ตรึงไว้ก่อน เพื่อไม่ให้การแก้รายการภายหลังเปลี่ยนรายละเอียดของสลิปเดิม
      const advance = l.advanceAmount != null ? Number(l.advanceAmount) : advances.get(l.employeeId) ?? 0;
      pushDeductions(items, adjustmentDeduction, advance, "หัก ขาด/ลา/สาย/อื่นๆ", true);
      // แสดงช่องค่าน้ำค่าไฟไว้เสมอ เพื่อให้แยกจากรายหักอื่นได้แม้งวดนี้ไม่มีการหัก
      items.push({ label: "ค่าน้ำค่าไฟ", amount: utilityDeduction, sign: "-" });
      if (ss !== 0) items.push({ label: "ประกันสังคม", amount: ss, sign: "-" });
      if (wht !== 0) items.push({ label: "ภาษีหัก ณ ที่จ่าย", amount: wht, sign: "-" });
      return {
        employeeId: l.employeeId,
        employeeName: l.employeeName,
        bankAccountNumber: l.employee.bankAccountNumber,
        nationalId: l.employee.nationalId,
        address: l.employee.address,
        branchOrPosition: l.employee.position,
        items,
        totalPay: Number(l.totalPay),
      };
    });
  }

  // OFFICE_MONTHLY — optional social security deduction, plus 3% withholding tax for freelance only
  return run.officeLines.map((l) => {
    const items: LineItem[] = [];
    const basePay = Number(l.basePay);
    const otPay = Number(l.otPay);
    const holidayPay = Number(l.holidayPay);
    const transportPay = Number(l.transportPay);
    const otherIncomeAmount = Number(l.otherIncomeAmount);
    const tiktokCommission = Number(l.tiktokCommission);
    const adjustmentDeduction = Number(l.adjustmentDeduction);
    const ss = Number(l.socialSecurityDeduction);
    const wht = Number(l.withholdingTax);
    if (basePay !== 0) items.push({ label: "เงินเดือนพื้นฐาน", amount: basePay, sign: "+" });
    if (otPay !== 0) items.push({ label: "ค่า OT", amount: otPay, sign: "+" });
    if (holidayPay !== 0) items.push({ label: "ค่าทำงานวันหยุด", amount: holidayPay, sign: "+" });
    if (transportPay !== 0) items.push({ label: "ค่ารถ", amount: transportPay, sign: "+" });
    if (otherIncomeAmount !== 0) items.push({ label: "เงินได้อื่นๆ", amount: otherIncomeAmount, sign: "+" });
    if (tiktokCommission !== 0) items.push({ label: "ค่าคอม TikTok", amount: tiktokCommission, sign: "+" });
    pushDeductions(items, adjustmentDeduction, advances.get(l.employeeId) ?? 0, "หัก ลา/ขาด/อื่นๆ");
    if (ss !== 0) items.push({ label: "ประกันสังคม", amount: ss, sign: "-" });
    if (wht !== 0) items.push({ label: "ภาษีหัก ณ ที่จ่าย", amount: wht, sign: "-" });
    return {
      employeeId: l.employeeId,
      employeeName: l.employeeName,
      bankAccountNumber: l.employee.bankAccountNumber,
      nationalId: l.employee.nationalId,
      address: l.employee.address,
      branchOrPosition: l.employee.position,
      items,
      totalPay: Number(l.totalPay),
    };
  });
}
