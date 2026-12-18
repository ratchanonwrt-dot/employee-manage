// ทดสอบสูตรจริงในหน่วยความจำ เพื่อไม่ต้องโหลด .env หรือเชื่อมฐานข้อมูล.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const cache = new Map();
let closedRuns = [];
const prisma = { payrollRun: { findMany: async () => closedRuns } };
function load(name) {
  if (name === "@/lib/prisma") return { prisma };
  assert.ok(["@/lib/payrollCalc", "@/lib/shiftCoverage", "@/lib/ptSocialSecurity"].includes(name), `Unexpected import: ${name}`);
  if (cache.has(name)) return cache.get(name).exports;
  const filename = path.join(root, "src", name.slice(2) + ".ts");
  const module = { exports: {} };
  cache.set(name, module);
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const run = vm.runInThisContext(`(function(require, module, exports) {${code}\n})`, { filename });
  run(load, module, module.exports);
  return module.exports;
}

async function main() {
  const calc = load("@/lib/payrollCalc");
  const { datesOfMonth, datesOfWeek } = load("@/lib/shiftCoverage");
  const pt = load("@/lib/ptSocialSecurity");
  const monthDates = datesOfMonth("2090-01");
  const rangeEnd = monthDates[monthDates.length - 1];
  const base = { enabled: true, isMonthEndPeriod: true, rangeEnd, basePayThisPeriod: 1000, earlierBasePayThisMonth: 1000, monthUnpaidLeave: 0, periodUnpaidLeave: 0, alreadyThisMonth: 83 };
  const auto = (patch) => calc.autoSocialSecurity({ ...base, ...patch }).deduction;
  assert.equal(auto({}), 83, "[test] งวดสองหัก 83 แทนส่วนต่าง 17");
  assert.equal(auto({ isMonthEndPeriod: false, alreadyThisMonth: 0 }), 83, "[test] งวดแรกหัก 83");
  assert.equal(auto({ earlierBasePayThisMonth: 0, alreadyThisMonth: 0 }), 83, "[test] รายเดือนหัก 83");
  assert.equal(auto({ enabled: false }), 0, "[test] ไม่เปิดประกันสังคมไม่หัก");
  assert.equal(auto({ basePayThisPeriod: 0, earlierBasePayThisMonth: 0, alreadyThisMonth: 0 }), 0, "[test] ไม่มีค่าจ้างไม่หัก");
  assert.equal(auto({ basePayThisPeriod: 2000, periodUnpaidLeave: 1000, monthUnpaidLeave: 1000 }), 83, "[test] คิดฐานหลังลาไม่รับค่าจ้าง");
  assert.equal(auto({ basePayThisPeriod: 1649.99, earlierBasePayThisMonth: 10000, alreadyThisMonth: 438 }), 83, "[test] ต่ำกว่าเกณฑ์ก่อนปัดเศษ");
  assert.equal(auto({ basePayThisPeriod: 1650, earlierBasePayThisMonth: 10000, alreadyThisMonth: 438 }), 145, "[test] เท่ากับ 1650 ใช้สูตรเดิม");
  assert.equal(auto({ basePayThisPeriod: 10000, earlierBasePayThisMonth: 10000, alreadyThisMonth: 438 }), 437, "[test] ยอดสูงใช้สูตรเดิม");
  assert.equal(auto({ alreadyThisMonth: 850 }), 25, "[test] ไม่เกินเพดานเดือน");
  assert.equal(auto({ alreadyThisMonth: 875 }), 0, "[test] เต็มเพดานแล้วไม่หักเพิ่ม");
  for (const isFinalForEmployee of [false, true]) {
    assert.equal(calc.workedDaysSocialSecurity({ enabled: true, isFinalForEmployee, wageThisPeriod: 1000, earlierWageThisMonth: 1000, alreadyThisMonth: 83, rangeEnd }).deduction, 83);
  }

  const employee = { id: "[test]-employee", name: "[test] ประกันสังคม", employeeType: "FIXED", salary: 2000, roomId: null, hireDate: null, resignDate: null, socialSecurityEnabled: true, socialSecurityAmountPeriod1: 0, socialSecurityAmountPeriod2: 0, withholdingTaxEnabled: false };
  const weekly = Object.fromEntries(["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map(day => [day, { status: "WORKING", branchId: "[test]-branch", shiftLength: "FULL_DAY" }]));
  const shared = { monthDates, rangeStart: monthDates[15], rangeEnd, adjustments: new Map(), utilityShares: new Map(), applyUtilityDeduction: true, socialSecurityPeriod1ById: new Map([[employee.id, 83]]), autoSocialSecurity: Object.fromEntries(["monthUnpaidLeaveById", "period1UnpaidLeaveById", "period1HolidayDaysById", "period1WorkedDaysById", "period1BasePayById"].map(key => [key, new Map()])) };
  for (const socialSecurityByWorkedDays of [false, true]) {
    const [row] = calc.computeBranchPayrollRows({ ...shared, staffList: [{ ...employee, socialSecurityByWorkedDays }], weeklyByStaff: new Map([[employee.id, weekly]]), overrideByKey: new Map() });
    assert.equal(row.socialSecurityDeduction, 83, "[test] เงินเดือนสาขา รวมวิธีตามวันทำงาน");
    assert.equal(row.totalPay, row.basePay - 83);
  }
  const [factory] = calc.computeFactoryPayrollRows({ ...shared, isSecondHalf: true, employees: [{ ...employee, position: null }], attendanceByEmployee: new Map() });
  assert.equal(factory.socialSecurityDeduction, 83, "[test] เงินเดือนโรงงาน");
  const [office] = calc.computeOfficePayrollRows({ monthDates, employees: [{ ...employee, salary: 1000, socialSecurityAmount: 0, otherIncomeAmount: 0, isFreelance: false }], adjustments: new Map(), tiktokCommissionByEmployee: new Map(), autoSocialSecurity: true });
  assert.equal(office.socialSecurityDeduction, 83, "[test] เงินเดือนออฟฟิศ");

  const weekDates = datesOfWeek("2090-01-02");
  const ptParams = { weekDates, staffList: [{ ...employee, employeeType: "PART_TIME", salary: 100 }], weeklyByStaff: new Map([[employee.id, weekly]]), overrideByKey: new Map() };
  assert.equal(calc.computePtWeeklyPayrollRows(ptParams)[0].socialSecurityDeduction, 83, "[test] PT งวดสัปดาห์ที่ไม่ใช่สิ้นเดือน");
  assert.equal(calc.computePtWeeklyPayrollRows({ ...ptParams, socialSecurityAlreadyThisMonthById: new Map([[employee.id, 850]]) })[0].socialSecurityDeduction, 25);
  const monthEndWeek = datesOfWeek("2090-01-30");
  assert.equal(pt.ptSocialSecurityMonth(monthEndWeek), "2090-01", "[test] สัปดาห์คร่อมเดือนลงยอดเดือนเดิม");
  const [ptCapped] = calc.computePtWeeklyPayrollRows({ ...ptParams, weekDates: monthEndWeek, staffList: [{ ...employee, employeeType: "PART_TIME", salary: 1000, socialSecurityAmountPeriod1: 438, socialSecurityAmountPeriod2: 437 }], socialSecurityAlreadyThisMonthById: new Map([[employee.id, 83]]) });
  assert.equal(ptCapped.socialSecurityDeduction, 792, "[test] PT ยอดปกติสิ้นเดือนเหลือเพดานหลังหักขั้นต่ำ");
  closedRuns = [
    { periodStart: new Date("2090-01-30T00:00:00Z"), lines: [{ employeeId: employee.id, socialSecurityDeduction: 875 }] },
    { periodStart: new Date("2090-02-06T00:00:00Z"), lines: [{ employeeId: employee.id, socialSecurityDeduction: 83 }] },
  ];
  // ใช้ข้อมูลจำลองเท่านั้น ไม่มีการสร้างหรืออ่านข้อมูลพนักงานจากฐานข้อมูล.
  const totals = await pt.loadPtSocialSecurityAlreadyThisMonth(datesOfWeek("2090-02-13"));
  assert.equal(totals.get(employee.id), 83, "[test] อ่านเฉพาะยอดเดือนเดียวกันจากงวดที่ปิดแล้ว");
  console.log("PASS: social security minimum across branch, worked-days, factory, office and PT; caps and frozen PT totals (no database)");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
