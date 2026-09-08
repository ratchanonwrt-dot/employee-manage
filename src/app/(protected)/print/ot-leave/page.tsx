import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import PrintButton from "@/components/PrintButton";
import type { PayrollAdjustmentType } from "@prisma/client";

function NotFound({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <p className="text-lg font-bold text-gray-400">{message}</p>
    </div>
  );
}

const TITLE: Record<PayrollAdjustmentType, string> = {
  OT: "ใบรับรอง OT",
  ABSENCE: "ใบขาดงาน",
  LEAVE: "ใบลา",
  LATE: "ใบมาสาย",
  ADVANCE: "ใบเบิกเงินล่วงหน้า",
  HOLIDAY: "ใบค่าทำงานวันหยุด",
  TRANSPORT_ADVANCE: "ใบค่ารถเบิกล่วงหน้า",
  TRANSPORT_REPAY: "ใบค่ารถเบิกคืน",
  OTHER_INCOME: "ใบเงินได้อื่นๆ",
  OTHER_DEDUCTION: "ใบหักอื่นๆ",
  REWARD: "ใบค่าเงินรางวัล",
  BACK_PAY: "ใบเงินจ่ายคืน",
  BONUS: "ใบโบนัส",
  OTHER_ADVANCE: "ใบเบิกล่วงหน้า (ไม่ใช่เงินเดือน)",
  WELFARE_FUND: "ใบหักกองทุนสงเคราะห์ลูกจ้าง",
};

const AMOUNT_LABEL: Record<PayrollAdjustmentType, string> = {
  OT: "ยอด OT (บวกเงินเดือน)",
  ABSENCE: "ยอดหัก (หักเงินเดือน)",
  LEAVE: "ยอดหัก (หักเงินเดือน)",
  LATE: "ยอดหัก (หักเงินเดือน)",
  ADVANCE: "ยอดเบิก (หักเงินเดือน)",
  HOLIDAY: "ยอดค่าทำงานวันหยุด (บวกเงินเดือน)",
  TRANSPORT_ADVANCE: "ยอดค่ารถเบิกล่วงหน้า (บวกเงินเดือน)",
  TRANSPORT_REPAY: "ยอดค่ารถเบิกคืน (บวกเงินเดือน)",
  OTHER_INCOME: "ยอดเงินได้อื่นๆ (บวกเงินเดือน)",
  OTHER_DEDUCTION: "ยอดหัก (หักเงินเดือน)",
  REWARD: "ยอดค่าเงินรางวัล (บวกเงินเดือน)",
  BACK_PAY: "ยอดเงินจ่ายคืน (บวกเงินเดือน)",
  BONUS: "ยอดโบนัส (บวกเงินเดือน)",
  OTHER_ADVANCE: "ยอดเบิก (หักเงินเดือน)",
  WELFARE_FUND: "ยอดหักกองทุนสงเคราะห์ลูกจ้าง (หักเงินเดือน)",
};

const POSITION_LABEL: Record<string, string> = { PACKING: "Packing", MACHINE: "Machine", STOCK: "Stock", RECIPE: "Recipe", OFFICER: "Officer" };

function amountLabelAndValue(type: PayrollAdjustmentType, amount: number) {
  if (type === "LEAVE" && amount === 0) {
    return { amountLabel: "สถานะ", amountValue: "ลาไม่หักเงิน" };
  }
  return { amountLabel: AMOUNT_LABEL[type], amountValue: `${amount.toLocaleString()} บาท` };
}

interface SlipData {
  title: string;
  employeeName: string;
  positionOrBranch: string | null;
  amountLabel: string;
  amountValue: string;
  note: string | null;
  recordedByName: string;
  recordedAt: Date;
  date: Date;
}

function Slip({ data }: { data: SlipData }) {
  return (
    <div className="mx-auto max-w-lg">
      <div className="mb-4 flex justify-end">
        <PrintButton />
      </div>
      <div className="rounded-2xl border-2 border-gray-300 bg-white p-8 print:border-0 print:p-0">
        <h1 className="mb-1 text-center text-2xl font-extrabold text-gray-800">{data.title}</h1>
        <p className="mb-6 text-center text-sm text-gray-400">Employee Manage — ระบบตารางเวรและเงินเดือน</p>

        <table className="mb-6 w-full text-sm">
          <tbody>
            <tr className="border-b border-gray-100">
              <td className="py-2 font-bold text-gray-500">ชื่อพนักงาน</td>
              <td className="py-2 text-right font-extrabold text-gray-800">{data.employeeName}</td>
            </tr>
            {data.positionOrBranch && (
              <tr className="border-b border-gray-100">
                <td className="py-2 font-bold text-gray-500">ตำแหน่ง/สาขา</td>
                <td className="py-2 text-right text-gray-700">{data.positionOrBranch}</td>
              </tr>
            )}
            <tr className="border-b border-gray-100">
              <td className="py-2 font-bold text-gray-500">วันที่</td>
              <td className="py-2 text-right text-gray-700">{data.date.toLocaleDateString("th-TH", { dateStyle: "long", timeZone: "UTC" })}</td>
            </tr>
            <tr className="border-b border-gray-100">
              <td className="py-2 font-bold text-gray-500">{data.amountLabel}</td>
              <td className="py-2 text-right text-lg font-extrabold text-brand-700">{data.amountValue}</td>
            </tr>
            {data.note && (
              <tr className="border-b border-gray-100">
                <td className="py-2 font-bold text-gray-500">หมายเหตุ</td>
                <td className="py-2 text-right text-gray-700">{data.note}</td>
              </tr>
            )}
            <tr>
              <td className="py-2 font-bold text-gray-500">บันทึกโดย</td>
              <td className="py-2 text-right text-gray-700">
                {data.recordedByName} เมื่อ {data.recordedAt.toLocaleString("th-TH")}
              </td>
            </tr>
          </tbody>
        </table>

        <div className="mt-16 grid grid-cols-2 gap-8 text-center text-sm text-gray-600">
          <div>
            <div className="mb-1 border-b border-gray-400 pb-8" />
            ลงชื่อพนักงาน
          </div>
          <div>
            <div className="mb-1 border-b border-gray-400 pb-8" />
            ลงชื่อ HR ผู้ตรวจสอบ
          </div>
        </div>
      </div>
    </div>
  );
}

export default async function OtLeaveSlipPage({
  searchParams,
}: {
  searchParams: { kind?: string; id?: string };
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return <NotFound message="กรุณาเข้าสู่ระบบก่อน" />;

  const { kind, id } = searchParams;
  if ((kind !== "branch" && kind !== "factory" && kind !== "office") || !id) {
    return <NotFound message="ลิงก์ไม่ถูกต้อง" />;
  }

  const role = session.user.role!;
  const permissions = await getPermissionMap(role);
  const requiredPermission = kind === "branch" ? "today.override.edit" : kind === "factory" ? "factory.attendance.edit" : "office.attendance.edit";
  if (!hasPermission(permissions, requiredPermission)) {
    return <NotFound message="ไม่มีสิทธิ์เข้าถึงหน้านี้" />;
  }

  if (kind === "branch") {
    const entry = await prisma.branchPayrollAdjustment.findUnique({
      where: { id },
      include: { employee: { select: { name: true, branch: { select: { name: true } } } }, recordedByUser: { select: { name: true } } },
    });
    if (!entry) return <NotFound message="ไม่พบข้อมูล" />;

    const data: SlipData = {
      title: TITLE[entry.type],
      employeeName: entry.employee.name,
      positionOrBranch: entry.employee.branch?.name ?? null,
      ...amountLabelAndValue(entry.type, Number(entry.amount)),
      note: entry.note,
      recordedByName: entry.recordedByUser.name,
      recordedAt: entry.createdAt,
      date: entry.date,
    };
    return <Slip data={data} />;
  }

  if (kind === "factory") {
    const entry = await prisma.factoryPayrollAdjustment.findUnique({
      where: { id },
      include: { employee: { select: { name: true, position: true } }, recordedByUser: { select: { name: true } } },
    });
    if (!entry) return <NotFound message="ไม่พบข้อมูล" />;

    const data: SlipData = {
      title: TITLE[entry.type],
      employeeName: entry.employee.name,
      positionOrBranch: entry.employee.position ? (POSITION_LABEL[entry.employee.position] ?? null) : null,
      ...amountLabelAndValue(entry.type, Number(entry.amount)),
      note: entry.note,
      recordedByName: entry.recordedByUser.name,
      recordedAt: entry.createdAt,
      date: entry.date,
    };
    return <Slip data={data} />;
  }

  const entry = await prisma.officePayrollAdjustment.findUnique({
    where: { id },
    include: { employee: { select: { name: true, position: true } }, recordedByUser: { select: { name: true } } },
  });
  if (!entry) return <NotFound message="ไม่พบข้อมูล" />;

  const data: SlipData = {
    title: TITLE[entry.type],
    employeeName: entry.employee.name,
    positionOrBranch: entry.employee.position,
    ...amountLabelAndValue(entry.type, Number(entry.amount)),
    note: entry.note,
    recordedByName: entry.recordedByUser.name,
    recordedAt: entry.createdAt,
    date: entry.date,
  };
  return <Slip data={data} />;
}
