import { prisma } from "@/lib/prisma";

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
      factoryLines: { include: { employee: { select: { position: true, nationalId: true, address: true } } } },
      officeLines: { include: { employee: { select: { position: true, nationalId: true, address: true, bankAccountNumber: true } } } },
    },
  });
}

type PayrollRunForPayslips = NonNullable<Awaited<ReturnType<typeof loadPayrollRunForPayslips>>>;

/** Normalizes a closed PayrollRun's frozen per-category lines (branch/PT, factory,
 * office) into one shared slip shape — each category has a different column set, so
 * fields the underlying model doesn't have are simply absent from that slip. */
export function buildPayslipData(run: PayrollRunForPayslips): SlipData[] {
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
      // Every applicable line always prints, even at 0 — a formal slip should show the
      // full breakdown structure (OT, deductions, etc.) instead of silently omitting
      // whichever categories happened to be zero this period.
      items.push({ label: "เงินเดือน/ค่าแรงพื้นฐาน", amount: basePay, sign: "+" });
      items.push({ label: "ค่า OT", amount: otPay, sign: "+" });
      items.push({ label: "ค่าทำงานวันหยุด", amount: holidayPay, sign: "+" });
      items.push({ label: "ค่ารถ", amount: transportPay, sign: "+" });
      items.push({ label: "เงินได้อื่นๆ", amount: otherIncome, sign: "+" });
      items.push({ label: "หัก ขาด/ลา/สาย/เบิกล่วงหน้า/อื่นๆ", amount: adjustmentDeduction, sign: "-" });
      items.push({ label: "ค่าน้ำค่าไฟ", amount: utilityDeduction, sign: "-" });
      items.push({ label: "ประกันสังคม", amount: ss, sign: "-" });
      items.push({ label: "หัก ณ ที่จ่าย 3%", amount: wht, sign: "-" });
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
      const adjustmentDeduction = Number(l.adjustmentDeduction);
      const utilityDeduction = Number(l.utilityDeduction);
      const ss = Number(l.socialSecurityDeduction);
      const wht = Number(l.withholdingTax);
      items.push({ label: "เงินเดือนพื้นฐาน", amount: basePay, sign: "+" });
      items.push({ label: "ค่า OT", amount: otPay, sign: "+" });
      items.push({ label: "ค่าทำงานวันหยุด", amount: holidayPay, sign: "+" });
      items.push({ label: "หัก ขาด/ลา/สาย/เบิกล่วงหน้า/อื่นๆ", amount: adjustmentDeduction, sign: "-" });
      items.push({ label: "ค่าน้ำค่าไฟ", amount: utilityDeduction, sign: "-" });
      items.push({ label: "ประกันสังคม", amount: ss, sign: "-" });
      items.push({ label: "หัก ณ ที่จ่าย 3%", amount: wht, sign: "-" });
      return {
        employeeId: l.employeeId,
        employeeName: l.employeeName,
        bankAccountNumber: null, // FactoryEmployee has no bank fields
        nationalId: l.employee.nationalId,
        address: l.employee.address,
        branchOrPosition: l.employee.position,
        items,
        totalPay: Number(l.totalPay),
      };
    });
  }

  // OFFICE_MONTHLY — no deductions of any kind
  return run.officeLines.map((l) => {
    const items: LineItem[] = [];
    const basePay = Number(l.basePay);
    const otPay = Number(l.otPay);
    items.push({ label: "เงินเดือนพื้นฐาน", amount: basePay, sign: "+" });
    items.push({ label: "ค่า OT", amount: otPay, sign: "+" });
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
