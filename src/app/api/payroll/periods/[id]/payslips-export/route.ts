import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requirePermission } from "@/lib/rolePermissions";
import { buildPayslipData, loadPayrollRunForPayslips, loadRunAdvances } from "@/lib/payslipData";
import { dateKey } from "@/lib/shiftCoverage";
import { loadPayToDirectory, accountCellText, bankLabel } from "@/lib/bankDirectory";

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
  // เบิกเงินล่วงหน้าแยกคอลัมน์ของตัวเอง — รายหักที่เหลือ (ขาด/ลา/สาย/อื่นๆ) อยู่อีกคอลัมน์
  "เบิกเงินล่วงหน้า",
  "หัก ขาด/ลา/สาย/อื่นๆ",
  "หัก ลา/ขาด/อื่นๆ",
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

  let slips = buildPayslipData(run, await loadRunAdvances(run));
  const only = req.nextUrl.searchParams.get("only");
  if (only) slips = slips.filter((s) => s.employeeId === only);
  if (slips.length === 0) return NextResponse.json({ error: "ไม่พบพนักงานในรอบนี้" }, { status: 404 });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("สลิปเงินเดือน");

  sheet.columns = [
    { header: "ชื่อ", key: "name", width: 28 },
    // บัญชีที่ต้องโอนเข้าจริง (บัญชีรวมตามช่องทางรับเงินถ้ามี) อยู่ติดชื่อ — เดิมอยู่ท้ายสุดหลัง
    // คอลัมน์รายการเงินสิบกว่าช่อง คนทำจ่ายมองไม่เห็นว่ามีธนาคาร
    { header: "ธนาคาร", key: "bankName", width: 24 },
    { header: "เลขบัญชี", key: "bankAccountNumber", width: 18, style: { numFmt: "@" } },
    { header: "ชื่อบัญชี", key: "bankAccountName", width: 26 },
    { header: "ตำแหน่ง/สาขา", key: "branchOrPosition", width: 22 },
    ...ITEM_COLUMNS.map((label) => ({ header: label, key: label, width: 20 })),
    { header: "ยอดจ่ายสุทธิ", key: "totalPay", width: 16 },
    { header: "ช่องทางรับเงิน", key: "channel", width: 24 },
    { header: "เลขบัตรประชาชน", key: "nationalId", width: 18, style: { numFmt: "@" } },
    { header: "ที่อยู่", key: "address", width: 30 },
  ];
  sheet.getRow(1).font = { bold: true };
  const payTo = await loadPayToDirectory();

  for (const s of slips) {
    const p = payTo.get(s.employeeId);
    const row: Record<string, string | number | null> = {
      name: s.employeeName,
      branchOrPosition: s.branchOrPosition,
      totalPay: s.totalPay,
      bankName: bankLabel(p?.bankName),
      bankAccountNumber: accountCellText(p),
      bankAccountName: p?.bankAccountName ?? "",
      channel: p?.channelLabel ?? "บัญชีตัวเอง",
      nationalId: s.nationalId,
      address: s.address,
    };
    for (const item of s.items) {
      row[item.label] = item.sign === "-" ? -item.amount : item.amount;
    }
    const added = sheet.addRow(row);
    // เลขบัญชี/เลขบัตรเป็นข้อความเสมอ กัน Excel ตัด 0 นำหน้า / แปลงเป็น 1.23E+12
    added.getCell("bankAccountNumber").value = String(row.bankAccountNumber ?? "");
    added.getCell("nationalId").value = String(row.nationalId ?? "");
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
