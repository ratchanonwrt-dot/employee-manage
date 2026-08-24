import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import PrintButton from "@/components/PrintButton";

function NotFound({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <p className="text-lg font-bold text-gray-400">{message}</p>
    </div>
  );
}

interface LineItem {
  label: string;
  amount: number;
  sign: "+" | "-";
}

interface SlipData {
  employeeName: string;
  bankAccountNumber: string | null;
  nationalId: string | null;
  address: string | null;
  branchOrPosition: string | null;
  items: LineItem[];
  totalPay: number;
}

function formatDate(d: Date) {
  return d.toLocaleDateString("th-TH", { dateStyle: "long", timeZone: "UTC" });
}

function Slip({ data, periodLabel, payDateLabel, isLast }: { data: SlipData; periodLabel: string; payDateLabel: string; isLast: boolean }) {
  return (
    <div className={isLast ? "" : "payslip-page"}>
      <div className="mx-auto max-w-md rounded-2xl border-2 border-gray-300 bg-white p-6 print:border-0 print:p-0">
        <h1 className="mb-1 text-center text-xl font-extrabold text-gray-800">สลิปเงินเดือน</h1>
        <p className="mb-4 text-center text-xs text-gray-400">Employee Manage — ระบบตารางเวรและเงินเดือน</p>
        <table className="mb-4 w-full text-sm">
          <tbody>
            <tr className="border-b border-gray-100">
              <td className="py-1.5 font-bold text-gray-500">ชื่อพนักงาน</td>
              <td className="py-1.5 text-right font-extrabold text-gray-800">{data.employeeName}</td>
            </tr>
            {data.bankAccountNumber && (
              <tr className="border-b border-gray-100">
                <td className="py-1.5 font-bold text-gray-500">เลขบัญชี</td>
                <td className="py-1.5 text-right text-gray-700">{data.bankAccountNumber}</td>
              </tr>
            )}
            {data.nationalId && (
              <tr className="border-b border-gray-100">
                <td className="py-1.5 font-bold text-gray-500">เลขบัตรประชาชน</td>
                <td className="py-1.5 text-right text-gray-700">{data.nationalId}</td>
              </tr>
            )}
            {data.address && (
              <tr className="border-b border-gray-100">
                <td className="py-1.5 font-bold text-gray-500">ที่อยู่</td>
                <td className="py-1.5 text-right text-gray-700">{data.address}</td>
              </tr>
            )}
            {data.branchOrPosition && (
              <tr className="border-b border-gray-100">
                <td className="py-1.5 font-bold text-gray-500">ตำแหน่ง/สาขา</td>
                <td className="py-1.5 text-right text-gray-700">{data.branchOrPosition}</td>
              </tr>
            )}
            <tr className="border-b border-gray-100">
              <td className="py-1.5 font-bold text-gray-500">งวด</td>
              <td className="py-1.5 text-right text-gray-700">{periodLabel}</td>
            </tr>
            <tr className="border-b border-gray-100">
              <td className="py-1.5 font-bold text-gray-500">วันที่จ่าย</td>
              <td className="py-1.5 text-right text-gray-700">{payDateLabel}</td>
            </tr>
          </tbody>
        </table>
        <table className="mb-4 w-full text-sm">
          <tbody>
            {data.items.map((item, i) => (
              <tr key={i} className="border-b border-gray-100">
                <td className="py-1.5 text-gray-600">{item.label}</td>
                <td className={`py-1.5 text-right font-medium ${item.sign === "+" ? "text-emerald-700" : "text-red-600"}`}>
                  {item.sign}
                  {item.amount.toLocaleString()} ฿
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex items-center justify-between rounded-xl bg-brand-50 px-4 py-3">
          <span className="text-sm font-bold text-brand-700">ยอดจ่ายสุทธิ</span>
          <span className="text-xl font-extrabold text-brand-700">{data.totalPay.toLocaleString()} ฿</span>
        </div>
        <div className="mt-10 grid grid-cols-2 gap-8 text-center text-xs text-gray-600">
          <div>
            <div className="mb-1 border-b border-gray-400 pb-6" />
            ลงชื่อพนักงาน
          </div>
          <div>
            <div className="mb-1 border-b border-gray-400 pb-6" />
            ลงชื่อ HR ผู้จ่าย
          </div>
        </div>
      </div>
    </div>
  );
}

const PERIOD_LABEL: Record<string, string> = {
  BRANCH_PERIOD_1: "งวดที่ 1 (1-15)",
  BRANCH_PERIOD_2: "งวดที่ 2 (16-สิ้นเดือน)",
  PART_TIME_WEEKLY: "รายสัปดาห์",
  FACTORY_PERIOD_1: "งวดที่ 1 (1-15)",
  FACTORY_PERIOD_2: "งวดที่ 2 (16-สิ้นเดือน)",
  OFFICE_MONTHLY: "รายเดือน",
};

export default async function PayslipsPrintPage({ params }: { params: { runId: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return <NotFound message="กรุณาเข้าสู่ระบบก่อน" />;

  const role = session.user.role!;
  const permissions = await getPermissionMap(role);
  if (!hasPermission(permissions, "payroll.period.close")) {
    return <NotFound message="ไม่มีสิทธิ์เข้าถึงหน้านี้" />;
  }

  const run = await prisma.payrollRun.findUnique({
    where: { id: params.runId },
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
  if (!run) return <NotFound message="ไม่พบรอบจ่ายเงินเดือน" />;

  const periodLabel = PERIOD_LABEL[run.periodType] ?? run.periodType;
  const payDateLabel = formatDate(run.payDate);

  let slips: SlipData[] = [];

  if (run.periodType === "BRANCH_PERIOD_1" || run.periodType === "BRANCH_PERIOD_2" || run.periodType === "PART_TIME_WEEKLY") {
    slips = run.lines.map((l) => {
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
      if (adjustmentDeduction !== 0) items.push({ label: "หัก ขาด/ลา/สาย/เบิกล่วงหน้า/อื่นๆ", amount: adjustmentDeduction, sign: "-" });
      if (utilityDeduction !== 0) items.push({ label: "ค่าน้ำค่าไฟ", amount: utilityDeduction, sign: "-" });
      if (ss !== 0) items.push({ label: "ประกันสังคม", amount: ss, sign: "-" });
      if (wht !== 0) items.push({ label: "หัก ณ ที่จ่าย 3%", amount: wht, sign: "-" });
      return {
        employeeName: l.employeeName,
        bankAccountNumber: l.employee.bankAccountNumber,
        nationalId: l.employee.nationalId,
        address: l.employee.address,
        branchOrPosition: l.employee.branch?.name ?? null,
        items,
        totalPay: Number(l.totalPay),
      };
    });
  } else if (run.periodType === "FACTORY_PERIOD_1" || run.periodType === "FACTORY_PERIOD_2") {
    slips = run.factoryLines.map((l) => {
      const items: LineItem[] = [];
      const basePay = Number(l.basePay);
      const otPay = Number(l.otPay);
      const holidayPay = Number(l.holidayPay);
      const adjustmentDeduction = Number(l.adjustmentDeduction);
      const utilityDeduction = Number(l.utilityDeduction);
      const ss = Number(l.socialSecurityDeduction);
      const wht = Number(l.withholdingTax);
      if (basePay !== 0) items.push({ label: "เงินเดือนพื้นฐาน", amount: basePay, sign: "+" });
      if (otPay !== 0) items.push({ label: "ค่า OT", amount: otPay, sign: "+" });
      if (holidayPay !== 0) items.push({ label: "ค่าทำงานวันหยุด", amount: holidayPay, sign: "+" });
      if (adjustmentDeduction !== 0) items.push({ label: "หัก ขาด/ลา/สาย/เบิกล่วงหน้า/อื่นๆ", amount: adjustmentDeduction, sign: "-" });
      if (utilityDeduction !== 0) items.push({ label: "ค่าน้ำค่าไฟ", amount: utilityDeduction, sign: "-" });
      if (ss !== 0) items.push({ label: "ประกันสังคม", amount: ss, sign: "-" });
      if (wht !== 0) items.push({ label: "หัก ณ ที่จ่าย 3%", amount: wht, sign: "-" });
      return {
        employeeName: l.employeeName,
        bankAccountNumber: null, // FactoryEmployee has no bank fields
        nationalId: l.employee.nationalId,
        address: l.employee.address,
        branchOrPosition: l.employee.position,
        items,
        totalPay: Number(l.totalPay),
      };
    });
  } else {
    // OFFICE_MONTHLY — no deductions of any kind
    slips = run.officeLines.map((l) => {
      const items: LineItem[] = [];
      const basePay = Number(l.basePay);
      const otPay = Number(l.otPay);
      if (basePay !== 0) items.push({ label: "เงินเดือนพื้นฐาน", amount: basePay, sign: "+" });
      if (otPay !== 0) items.push({ label: "ค่า OT", amount: otPay, sign: "+" });
      return {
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

  if (slips.length === 0) return <NotFound message="ไม่มีพนักงานในรอบนี้" />;

  return (
    <div>
      <style>{"@page { size: A5; margin: 10mm; } .payslip-page { break-after: page; }"}</style>
      <div className="mb-4 flex justify-end">
        <PrintButton />
      </div>
      <div className="space-y-4 print:space-y-0">
        {slips.map((s, i) => (
          <Slip key={i} data={s} periodLabel={periodLabel} payDateLabel={payDateLabel} isLast={i === slips.length - 1} />
        ))}
      </div>
    </div>
  );
}
