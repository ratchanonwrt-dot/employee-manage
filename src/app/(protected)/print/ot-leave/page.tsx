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

interface SlipData {
  title: string;
  employeeName: string;
  positionOrBranch: string | null;
  amountLabel: string;
  amountValue: string;
  note: string | null;
  recordedByName: string;
  recordedAt: Date;
}

function Slip({ data, date }: { data: SlipData; date: string }) {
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
              <td className="py-2 text-right text-gray-700">{new Date(`${date}T00:00:00.000Z`).toLocaleDateString("th-TH", { dateStyle: "long" })}</td>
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
  searchParams: { kind?: string; employeeId?: string; date?: string };
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return <NotFound message="กรุณาเข้าสู่ระบบก่อน" />;

  const { kind, employeeId, date } = searchParams;
  if ((kind !== "branch" && kind !== "factory") || !employeeId || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return <NotFound message="ลิงก์ไม่ถูกต้อง" />;
  }

  const role = session.user.role!;
  const permissions = await getPermissionMap(role);
  const requiredPermission = kind === "branch" ? "today.override.edit" : "factory.attendance.edit";
  if (!hasPermission(permissions, requiredPermission)) {
    return <NotFound message="ไม่มีสิทธิ์เข้าถึงหน้านี้" />;
  }

  const dateObj = new Date(`${date}T00:00:00.000Z`);

  if (kind === "branch") {
    const [employee, override] = await Promise.all([
      prisma.employee.findUnique({ where: { id: employeeId }, select: { name: true } }),
      prisma.dailyShiftOverride.findUnique({
        where: { employeeId_date: { employeeId, date: dateObj } },
        include: { recordedByUser: { select: { name: true } }, branch: { select: { name: true } } },
      }),
    ]);
    if (!employee || !override) return <NotFound message="ไม่พบข้อมูล" />;

    const isOt = Number(override.otAmount) > 0;
    const data: SlipData = isOt
      ? {
          title: "ใบรับรอง OT",
          employeeName: employee.name,
          positionOrBranch: override.branch?.name ?? null,
          amountLabel: "ยอด OT",
          amountValue: `${Number(override.otAmount).toLocaleString()} บาท`,
          note: override.note,
          recordedByName: override.recordedByUser.name,
          recordedAt: override.createdAt,
        }
      : {
          title: "ใบลา",
          employeeName: employee.name,
          positionOrBranch: override.branch?.name ?? null,
          amountLabel: "สถานะ",
          amountValue: override.isPaidLeave ? "ลาแบบไม่หักเงิน" : "ขาดงาน (หักเงิน)",
          note: override.note,
          recordedByName: override.recordedByUser.name,
          recordedAt: override.createdAt,
        };
    return <Slip data={data} date={date} />;
  }

  const positionLabel: Record<string, string> = { PACKING: "Packing", MACHINE: "Machine", STOCK: "Stock", RECIPE: "Recipe", OFFICER: "Officer" };
  const [employee, attendance] = await Promise.all([
    prisma.factoryEmployee.findUnique({ where: { id: employeeId }, select: { name: true, position: true } }),
    prisma.factoryDailyAttendance.findUnique({
      where: { employeeId_date: { employeeId, date: dateObj } },
      include: { recordedByUser: { select: { name: true } } },
    }),
  ]);
  if (!employee || !attendance) return <NotFound message="ไม่พบข้อมูล" />;

  const isOt = Number(attendance.otAmount) > 0;
  const data: SlipData = isOt
    ? {
        title: "ใบรับรอง OT",
        employeeName: employee.name,
        positionOrBranch: positionLabel[employee.position] ?? null,
        amountLabel: "ยอด OT",
        amountValue: `${Number(attendance.otAmount).toLocaleString()} บาท${Number(attendance.otHours) > 0 ? ` (${Number(attendance.otHours)} ชั่วโมง)` : ""}`,
        note: attendance.note,
        recordedByName: attendance.recordedByUser.name,
        recordedAt: attendance.createdAt,
      }
    : {
        title: "ใบลา",
        employeeName: employee.name,
        positionOrBranch: positionLabel[employee.position] ?? null,
        amountLabel: "สถานะ",
        amountValue: attendance.status === "LEAVE" ? "ลาแบบไม่หักเงิน" : "ขาดงาน (หักเงิน)",
        note: attendance.note,
        recordedByName: attendance.recordedByUser.name,
        recordedAt: attendance.createdAt,
      };
  return <Slip data={data} date={date} />;
}
