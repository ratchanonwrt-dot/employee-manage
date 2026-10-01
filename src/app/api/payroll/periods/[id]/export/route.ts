import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { dateKey } from "@/lib/shiftCoverage";
import { loadPayToDirectory, accountCellText, bankLabel } from "@/lib/bankDirectory";

/** ไฟล์รายชื่อโอนเงินของรอบที่ปิดแล้ว — ใช้ได้ทุกหมวด (สาขา/PT ใช้ lines, โรงงาน factoryLines,
 * ออฟฟิส officeLines). บัญชีที่แสดงคือบัญชีที่ต้องโอนเข้าจริง (บัญชีรวมตามช่องทางรับเงินถ้ามี)
 * เพราะทีมเอาไฟล์นี้ไปทำจ่ายต่อโดยตรง. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("payroll.period.close");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const personSelect = { select: { nationalId: true, address: true } } as const;
  const run = await prisma.payrollRun.findUnique({
    where: { id: params.id },
    include: {
      lines: { include: { employee: personSelect } },
      factoryLines: { include: { employee: personSelect } },
      officeLines: { include: { employee: personSelect } },
    },
  });
  if (!run) return NextResponse.json({ error: "ไม่พบรอบจ่ายเงินเดือน" }, { status: 404 });

  const allLines = [...run.lines, ...run.factoryLines, ...run.officeLines].map((l) => ({
    employeeId: l.employeeId,
    name: l.employeeName,
    totalPay: Number(l.totalPay),
    nationalId: l.employee.nationalId ?? "",
    address: l.employee.address ?? "",
  }));
  const payable = allLines.filter((l) => l.totalPay > 0).sort((a, b) => a.name.localeCompare(b.name, "th"));
  const payTo = await loadPayToDirectory();

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("รายชื่อโอนเงิน");

  // เลขบัญชี/เลขบัตรประชาชนเป็นตัวเลขล้วนที่ยาวเกินความแม่นยำของ Excel (>15 หลัก)
  // และมักขึ้นต้นด้วย 0 — ถ้าปล่อยให้ Excel เดาชนิดข้อมูลเอง (แบบไฟล์ CSV เดิม) จะโดน
  // แปลงเป็นเลขทางวิทยาศาสตร์ (1.23E+12) หรือตัดเลข 0 นำหน้าออก ดูเหมือนตัวอักษรแปลกๆ
  // ให้กำหนด numFmt เป็น "@" (ข้อความ) ตรงๆ ในไฟล์ ป้องกันปัญหานี้ทั้งหมด
  sheet.columns = [
    // ธนาคาร + เลขบัญชี ติดกันหลังชื่อ — คนโอนอ่านคู่กันได้ทันทีโดยไม่ต้องไล่หาคอลัมน์
    { header: "ชื่อ", key: "name", width: 26 },
    { header: "ธนาคาร", key: "bankName", width: 24 },
    { header: "เลขบัญชี", key: "bankAccountNumber", width: 18, style: { numFmt: "@" } },
    { header: "ชื่อบัญชี", key: "bankAccountName", width: 26 },
    { header: "ช่องทางรับเงิน", key: "channel", width: 26 },
    { header: "เลขบัตรประชาชน", key: "nationalId", width: 18, style: { numFmt: "@" } },
    { header: "ที่อยู่", key: "address", width: 32 },
    { header: "ยอดโอน", key: "totalPay", width: 14 },
  ];
  sheet.getRow(1).font = { bold: true };

  for (const l of payable) {
    const p = payTo.get(l.employeeId);
    sheet.addRow({
      name: l.name,
      bankAccountNumber: accountCellText(p),
      bankName: bankLabel(p?.bankName),
      bankAccountName: p?.bankAccountName ?? "",
      channel: p?.channelLabel ?? "บัญชีตัวเอง",
      nationalId: l.nationalId,
      address: l.address,
      totalPay: Number(l.totalPay.toFixed(2)),
    });
  }
  // ล็อกชนิดข้อมูลของคอลัมน์เลขบัญชีและเลขบัตรให้เป็นข้อความจริงๆ (ไม่ใช่แค่รูปแบบการแสดงผล)
  // กันไว้อีกชั้นเผื่อ Excel ยังพยายามตีความเป็นตัวเลขตอนเปิดไฟล์
  for (let i = 2; i <= sheet.rowCount; i++) {
    for (const key of ["bankAccountNumber", "nationalId"]) {
      const cell = sheet.getRow(i).getCell(key);
      cell.value = String(cell.value ?? "");
    }
  }
  const totalRow = sheet.addRow({ name: "รวม", totalPay: Number(payable.reduce((s, l) => s + l.totalPay, 0).toFixed(2)) });
  totalRow.font = { bold: true };

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = `payroll_${run.periodType}_${dateKey(run.periodStart)}.xlsx`;

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
