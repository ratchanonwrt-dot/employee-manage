// One-off: fill FactoryPayrollRunLine.transportPay / otherIncomeAmount on runs closed
// before those columns existed. The amounts were already inside totalPay; they come
// from the same ledger rows the period paid (non-OT ledger rows count in the period
// they're dated). Each line is only written when its unexplained part of totalPay
// equals the ledger sum exactly, so no total ever changes. Safe to re-run.
const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();
const TRANSPORT = ["TRANSPORT_ADVANCE", "TRANSPORT_REPAY"];
const OTHER = ["OTHER_INCOME", "REWARD", "BACK_PAY", "BONUS"];

(async () => {
  const runs = await p.payrollRun.findMany({
    where: { periodType: { in: ["FACTORY_PERIOD_1", "FACTORY_PERIOD_2"] } },
    include: { factoryLines: true },
    orderBy: { periodStart: "asc" },
  });
  let written = 0, skipped = 0;
  for (const run of runs) {
    const ledger = await p.factoryPayrollAdjustment.findMany({
      where: { date: { gte: run.periodStart, lte: run.periodEnd }, type: { in: [...TRANSPORT, ...OTHER] } },
    });
    for (const l of run.factoryLines) {
      const n = (k) => Number(l[k]);
      const unexplained = Math.round(n("totalPay") - (n("basePay") + n("otPay") + n("holidayPay") + n("transportPay") + n("otherIncomeAmount") - n("adjustmentDeduction") - n("utilityDeduction") - n("socialSecurityDeduction") - n("withholdingTax")));
      if (unexplained === 0) continue;
      const mine = ledger.filter((a) => a.employeeId === l.employeeId);
      const transport = mine.filter((a) => TRANSPORT.includes(a.type)).reduce((t, a) => t + Number(a.amount), 0);
      const other = mine.filter((a) => OTHER.includes(a.type)).reduce((t, a) => t + Number(a.amount), 0);
      if (Math.round(transport + other) !== unexplained) {
        skipped++;
        console.log(`SKIP ${run.periodType} ${run.periodStart.toISOString().slice(0, 10)} ${l.employeeName.trim()}: unexplained ${unexplained} != ledger ${transport + other}`);
        continue;
      }
      await p.factoryPayrollRunLine.update({ where: { id: l.id }, data: { transportPay: transport, otherIncomeAmount: other } });
      written++;
      console.log(`${run.periodType} ${run.periodStart.toISOString().slice(0, 10)} ${l.employeeName.trim()}: ค่ารถ ${transport}, เงินได้อื่นๆ ${other}`);
    }
  }
  console.log(`done — ${written} lines filled, ${skipped} skipped`);
  await p.$disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
