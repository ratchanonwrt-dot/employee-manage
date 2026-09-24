import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requirePermission } from "@/lib/rolePermissions";
import { buildPayslipData, loadPayrollRunForPayslips, PERIOD_LABEL } from "@/lib/payslipData";
import { dateKey } from "@/lib/shiftCoverage";

// Union of every pay-item label used across branch/PT, factory, and office slips
// (see payslipData.ts) — each becomes its own spreadsheet column, blank where a
// category doesn't have that item, so one workbook covers every category.
const ITEM_COLUMNS = [
  "เงินเดือน/ค่าแรงพื้นฐาน",
  "เงินเดือนพื้นฐาน",
  "ค่า OT",
  "ค่าทำงานวันหยุด",
  "ค่ารถ",
  "เงินได้อื่นๆ",
  "ค่าคอม TikTok",
  "หัก ขาด/ลา/สาย/เบิกล่วงหน้า/อื่นๆ",
  "หัก ลา/ขาด/เบิกล่วงหน้า/อื่นๆ",
  "ค่าน้ำค่าไฟ",
  "ประกันสังคม",
  // ไม่ระบุ 3% เพราะยอดอาจมาจากภาษีที่ HR ตั้งเองในหน้าภงด.1 — ต้องตรงกับ label ใน payslipData.ts
  "ภาษีหัก ณ ที่จ่าย",
] as const;

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("payroll.period.close");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const run = await loadPayrollRunForPayslips(params.id);
  if (!run) return NextResponse.json({ error: "ไม่พบรอบจ่ายเงินเดือน" }, { status: 404 });

  let slips = buildPayslipData(run);
  const only = req.nextUrl.searchParams.get("only");
  if (only) slips = slips.filter((s) => s.employeeId === only);
  if (slips.length === 0) return NextResponse.json({ error: "ไม่พบพนักงานในรอบนี้" }, { status: 404 });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("สลิปเงินเดือน");

  sheet.columns = [
    { header: "ชื่อ", key: "name", width: 28 },
    { header: "ตำแหน่ง/สาขา", key: "branchOrPosition", width: 22 },
    ...ITEM_COLUMNS.map((label) => ({ header: label, key: label, width: 20 })),
    { header: "ยอดจ่ายสุทธิ", key: "totalPay", width: 16 },
    { header: "เลขบัญชี", key: "bankAccountNumber", width: 18 },
    { header: "เลขบัตรประชาชน", key: "nationalId", width: 18 },
    { header: "ที่อยู่", key: "address", width: 30 },
  ];
  sheet.getRow(1).font = { bold: true };

  for (const s of slips) {
    const row: Record<string, string | number | null> = {
      name: s.employeeName,
      branchOrPosition: s.branchOrPosition,
      totalPay: s.totalPay,
      bankAccountNumber: s.bankAccountNumber,
      nationalId: s.nationalId,
      address: s.address,
    };
    for (const item of s.items) {
      row[item.label] = item.sign === "-" ? -item.amount : item.amount;
    }
    sheet.addRow(row);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const namePart = only ? slips[0].employeeName.replace(/[^\p{L}\p{N}]+/gu, "_") : "all";
  const filename = `payslips_${run.periodType}_${dateKey(run.periodStart)}_${namePart}.xlsx`;

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      // filename* (RFC 5987) carries the real Thai name; the plain filename= stays
      // ASCII-only as a fallback for clients that don't understand filename*.
      "Content-Disposition": `attachment; filename="${filename.replace(/[^\x20-\x7E]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  });
}
