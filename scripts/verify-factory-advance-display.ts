import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { splitPayrollDeductions } from "../src/lib/payrollDeductionDisplay";

type GroupFilter = { type: string; date: { gte: Date; lte: Date }; employeeId: { in: string[] } };
type GroupResult = { employeeId: string; _sum: { amount: number } };
type Item = { label: string; amount: number; sign: "+" | "-" };
const calls: { category: string; where: GroupFilter }[] = [];
let legacyFactoryRows: GroupResult[] = [];
const employeeId = "[test] factory-advance-2090";
const periodStart = new Date("2090-01-01T00:00:00Z");
const periodEnd = new Date("2090-01-15T00:00:00Z");

// โหลดเฉพาะฟังก์ชันจัดรูปแบบพร้อม Prisma จำลอง เพื่อให้ทดสอบรอบเก่าได้โดยไม่อ่าน env หรือเชื่อมฐานข้อมูล
const source = readFileSync(resolve("src/lib/payslipData.ts"), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const moduleExports: Record<string, unknown> = {};
const fakePrisma = {
  branchPayrollAdjustment: { groupBy: async ({ where }: { where: GroupFilter }) => { calls.push({ category: "branch", where }); return []; } },
  factoryPayrollAdjustment: { groupBy: async ({ where }: { where: GroupFilter }) => { calls.push({ category: "factory", where }); return legacyFactoryRows; } },
};
runInNewContext(compiled, {
  exports: moduleExports,
  require: (id: string) => {
    if (id === "@/lib/prisma") return { prisma: fakePrisma };
    if (id === "@/lib/payrollDeductionDisplay") return { splitPayrollDeductions };
    throw new Error(`Unexpected dependency in no-database test: ${id}`);
  },
  Map,
  Date,
});

function factoryRun(advanceAmount: number | null, adjustmentDeduction = 1200) {
  return {
    periodType: "FACTORY_PERIOD_1", periodStart, periodEnd,
    factoryLines: [{
      employeeId, employeeName: "[test] พนักงานโรงงาน 2090", advanceAmount, adjustmentDeduction,
      basePay: 31200, otPay: 0, holidayPay: 0, transportPay: 0, otherIncomeAmount: 0,
      utilityDeduction: 0, socialSecurityDeduction: 0, withholdingTax: 0, totalPay: 31200 - adjustmentDeduction,
      employee: { bankAccountNumber: null, nationalId: null, address: null, position: "PACKING" },
    }],
  };
}
const { loadRunAdvances, buildPayslipData } = moduleExports as {
  loadRunAdvances: (run: ReturnType<typeof factoryRun>) => Promise<Map<string, number>>;
  buildPayslipData: (run: ReturnType<typeof factoryRun>, advances?: Map<string, number>) => { items: Item[]; totalPay: number }[];
};

async function main() {
  for (const [total, advance, expectedAdvance, expectedOther] of [
    [1200, 900, 900, 300], [900, 900, 900, 0], [300, 0, 0, 300], [0, 0, 0, 0],
    [1200, 1500, 1200, 0], [300, -20, 0, 300],
  ]) {
    const split = splitPayrollDeductions(total, advance);
    assert.equal(split.advanceAmount, expectedAdvance);
    assert.equal(split.otherDeduction, expectedOther);
    assert.equal(split.advanceAmount + split.otherDeduction, total);
  }

  const frozen = factoryRun(900);
  const frozenAdvances = await loadRunAdvances(frozen);
  assert.equal(frozenAdvances.get(employeeId), 900);
  assert.equal(calls.length, 0, "Frozen advances must not be re-read from the ledger");
  const slip = buildPayslipData(frozen, new Map([[employeeId, 1100]]))[0];
  assert.equal(slip.items.find((item) => item.label === "เบิกเงินล่วงหน้า")?.amount, 900);
  assert.equal(slip.items.find((item) => item.label === "หัก ขาด/ลา/สาย/อื่นๆ")?.amount, 300);
  assert.equal(slip.totalPay, 30000);
  assert.equal(slip.items.reduce((sum, item) => sum + (item.sign === "+" ? item.amount : -item.amount), 0), slip.totalPay);

  const zero = factoryRun(0);
  assert.equal((await loadRunAdvances(zero)).get(employeeId), 0);
  assert.equal(calls.length, 0, "A frozen zero must not fall back to current ledger entries");
  const zeroSlip = buildPayslipData(zero, new Map([[employeeId, 1100]]))[0];
  assert.equal(zeroSlip.items.find((item) => item.label === "เบิกเงินล่วงหน้า")?.amount, 0);
  assert.equal(zeroSlip.items.find((item) => item.label === "หัก ขาด/ลา/สาย/อื่นๆ")?.amount, 1200);
  assert.equal(zeroSlip.items.find((item) => item.label === "ค่าน้ำค่าไฟ")?.amount, 0);

  const advanceOnlySlip = buildPayslipData(factoryRun(900, 900))[0];
  assert.equal(advanceOnlySlip.items.find((item) => item.label === "หัก ขาด/ลา/สาย/อื่นๆ")?.amount, 0);

  const withUtilities = factoryRun(900);
  withUtilities.factoryLines[0].utilityDeduction = 700;
  withUtilities.factoryLines[0].totalPay = 29300;
  const utilitySlip = buildPayslipData(withUtilities)[0];
  assert.equal(utilitySlip.items.find((item) => item.label === "เบิกเงินล่วงหน้า")?.amount, 900);
  assert.equal(utilitySlip.items.find((item) => item.label === "หัก ขาด/ลา/สาย/อื่นๆ")?.amount, 300);
  assert.equal(utilitySlip.items.find((item) => item.label === "ค่าน้ำค่าไฟ")?.amount, 700);
  assert.equal(utilitySlip.items.filter((item) => item.label === "ค่าน้ำค่าไฟ").length, 1);
  assert.equal(utilitySlip.totalPay, 29300);
  assert.equal(utilitySlip.items.reduce((sum, item) => sum + (item.sign === "+" ? item.amount : -item.amount), 0), utilitySlip.totalPay);

  legacyFactoryRows = [{ employeeId, _sum: { amount: 900 } }];
  const legacy = factoryRun(null);
  const legacyAdvances = await loadRunAdvances(legacy);
  assert.equal(legacyAdvances.get(employeeId), 900);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].category, "factory");
  assert.equal(calls[0].where.type, "ADVANCE");
  assert.equal(calls[0].where.employeeId.in.length, 1);
  assert.equal(calls[0].where.employeeId.in[0], employeeId);
  assert.equal(calls[0].where.date.gte, periodStart);
  assert.equal(calls[0].where.date.lte, periodEnd);
  const legacySlip = buildPayslipData(legacy, legacyAdvances)[0];
  assert.equal(legacySlip.items.find((item) => item.label === "เบิกเงินล่วงหน้า")?.amount, 900);
  assert.equal(legacySlip.items.find((item) => item.label === "หัก ขาด/ลา/สาย/อื่นๆ")?.amount, 300);
  assert.equal(legacySlip.totalPay, 30000);
  console.log("PASS: separate advances, other deductions and utilities; zero amounts; frozen/legacy slips; unchanged totals; no database connection");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
