import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import PrintButton from "@/components/PrintButton";
import { buildPayslipData, loadPayrollRunForPayslips, PERIOD_LABEL, type SlipData } from "@/lib/payslipData";

function NotFound({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <p className="text-lg font-bold text-gray-400">{message}</p>
    </div>
  );
}

function formatDate(d: Date) {
  return d.toLocaleDateString("th-TH", { dateStyle: "long", timeZone: "UTC" });
}

function Slip({ data, periodLabel, payDateLabel }: { data: SlipData; periodLabel: string; payDateLabel: string }) {
  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border-2 border-gray-300 bg-white p-6 print:border-0 print:p-3">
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
  );
}

export default async function PayslipsPrintPage({ params, searchParams }: { params: { runId: string }; searchParams: { only?: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return <NotFound message="กรุณาเข้าสู่ระบบก่อน" />;

  const role = session.user.role!;
  const permissions = await getPermissionMap(role);
  if (!hasPermission(permissions, "payroll.period.close")) {
    return <NotFound message="ไม่มีสิทธิ์เข้าถึงหน้านี้" />;
  }

  const run = await loadPayrollRunForPayslips(params.runId);
  if (!run) return <NotFound message="ไม่พบรอบจ่ายเงินเดือน" />;

  const periodLabel = PERIOD_LABEL[run.periodType] ?? run.periodType;
  const payDateLabel = formatDate(run.payDate);

  let slips = buildPayslipData(run);
  // ?only=<employeeId> — a per-employee download link opens this same page scoped
  // to one slip, so "print → save as PDF" produces a single-page PDF for just them.
  if (searchParams.only) slips = slips.filter((s) => s.employeeId === searchParams.only);

  if (slips.length === 0) return <NotFound message={searchParams.only ? "ไม่พบพนักงานคนนี้ในรอบนี้" : "ไม่มีพนักงานในรอบนี้"} />;

  const excelHref = `/api/payroll/periods/${params.runId}/payslips-export${searchParams.only ? `?only=${searchParams.only}` : ""}`;

  // Bulk printing (many employees) pairs two A5-portrait slips side by side on one
  // A4-landscape sheet — two A5 portrait pages placed edge to edge are almost exactly
  // A4-landscape width (148mm × 2 ≈ 297mm), so this is the standard "A5-on-A4, 2-up"
  // layout: cut each printed sheet in half down the dashed guide to get two A5 slips.
  // A single downloaded slip (?only=) just gets its own plain A5 page — pairing would
  // waste half a sheet for one person.
  const pairs: SlipData[][] = [];
  if (searchParams.only) {
    pairs.push(slips);
  } else {
    for (let i = 0; i < slips.length; i += 2) pairs.push(slips.slice(i, i + 2));
  }

  return (
    <div>
      <style>
        {searchParams.only
          ? "@page { size: A5; margin: 10mm; }"
          : "@page { size: A4 landscape; margin: 8mm; } .payslip-pair { display: flex; gap: 8mm; } .payslip-pair > div:first-child { border-right: 1px dashed #bbb; padding-right: 8mm; }"}
        {".payslip-page { break-after: page; }"}
      </style>
      <div className="no-print mb-6 rounded-2xl border-2 border-brand-200 bg-brand-50 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-extrabold text-brand-700">
              {searchParams.only ? `ดาวน์โหลดสลิปของ ${slips[0].employeeName}` : `ดาวน์โหลดสลิปเงินเดือนทั้งหมด (${slips.length} คน)`}
            </p>
            <p className="text-xs text-gray-500">
              PDF: กด Print แล้วเลือก &quot;Save as PDF&quot; ในเบราว์เซอร์ — Excel: ดาวน์โหลดไฟล์ตารางสรุปได้ทันที
              {!searchParams.only && " — พิมพ์กระดาษ A4 ได้สลิป A5 2 ใบ/แผ่น ตัดตามเส้นประ"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <PrintButton />
            <a
              href={excelHref}
              className="no-print rounded-full bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-700"
            >
              📊 ดาวน์โหลด Excel
            </a>
          </div>
        </div>

        {!searchParams.only && (
          <div className="no-print mt-4 max-h-64 overflow-y-auto rounded-xl border border-brand-100 bg-white">
            <p className="border-b border-brand-100 px-4 py-2 text-xs font-bold text-gray-500">ดาวน์โหลดแยกรายคน</p>
            <ul className="divide-y divide-gray-100">
              {slips.map((s) => (
                <li key={s.employeeId} className="flex items-center justify-between gap-3 px-4 py-2">
                  <span className="text-sm font-medium text-gray-700">{s.employeeName}</span>
                  <span className="flex shrink-0 gap-2">
                    <a
                      href={`/print/payslips/${params.runId}?only=${s.employeeId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600 hover:bg-gray-200"
                    >
                      🖨️ PDF
                    </a>
                    <a
                      href={`/api/payroll/periods/${params.runId}/payslips-export?only=${s.employeeId}`}
                      className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                    >
                      📊 Excel
                    </a>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="space-y-4 print:space-y-0">
        {pairs.map((pair, i) => (
          <div key={i} className={`payslip-pair ${i === pairs.length - 1 ? "" : "payslip-page"}`}>
            {pair.map((s) => (
              <div key={s.employeeId} className="flex-1">
                <Slip data={s} periodLabel={periodLabel} payDateLabel={payDateLabel} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
