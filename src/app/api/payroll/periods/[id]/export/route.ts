import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { dateKey } from "@/lib/shiftCoverage";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("payroll.period.close");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const run = await prisma.payrollRun.findUnique({
    where: { id: params.id },
    include: {
      lines: {
        include: {
          employee: {
            select: { bankName: true, bankAccountNumber: true, bankAccountName: true, nationalId: true, address: true },
          },
        },
      },
    },
  });
  if (!run) return NextResponse.json({ error: "ไม่พบรอบจ่ายเงินเดือน" }, { status: 404 });

  const payable = run.lines.filter((l) => Number(l.totalPay) > 0).sort((a, b) => a.employeeName.localeCompare(b.employeeName, "th"));

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("รายชื่อโอนเงิน");

  // เลขบัญชี/เลขบัตรประชาชนเป็นตัวเลขล้วนที่ยาวเกินความแม่นยำของ Excel (>15 หลัก)
  // และมักขึ้นต้นด้วย 0 — ถ้าปล่อยให้ Excel เดาชนิดข้อมูลเอง (แบบไฟล์ CSV เดิม) จะโดน
  // แปลงเป็นเลขทางวิทยาศาสตร์ (1.23E+12) หรือตัดเลข 0 นำหน้าออก ดูเหมือนตัวอักษรแปลกๆ
  // ให้กำหนด numFmt เป็น "@" (ข้อความ) ตรงๆ ในไฟล์ ป้องกันปัญหานี้ทั้งหมด
  sheet.columns = [
    { header: "ชื่อ", key: "name", width: 26 },
    { header: "เลขบัญชี", key: "bankAccountNumber", width: 18, style: { numFmt: "@" } },
    { header: "ธนาคาร", key: "bankName", width: 16 },
    { header: "ชื่อบัญชี", key: "bankAccountName", width: 26 },
    { header: "เลขบัตรประชาชน", key: "nationalId", width: 18, style: { numFmt: "@" } },
    { header: "ที่อยู่", key: "address", width: 32 },
    { header: "ยอดโอน", key: "totalPay", width: 14 },
  ];
  sheet.getRow(1).font = { bold: true };

  for (const l of payable) {
    sheet.addRow({
      name: l.employeeName,
      bankAccountNumber: l.employee.bankAccountNumber ?? "⚠ ยังไม่มีเลขบัญชี",
      bankName: l.employee.bankName ?? "",
      bankAccountName: l.employee.bankAccountName ?? "",
      nationalId: l.employee.nationalId ?? "",
      address: l.employee.address ?? "",
      totalPay: Number(Number(l.totalPay).toFixed(2)),
    });
  }
  // ล็อกชนิดข้อมูลของ 2 คอลัมน์นี้ให้เป็นข้อความจริงๆ (ไม่ใช่แค่รูปแบบการแสดงผล)
  // กันไว้อีกชั้นเผื่อ Excel ยังพยายามตีความเป็นตัวเลขตอนเปิดไฟล์
  for (let i = 2; i <= sheet.rowCount; i++) {
    sheet.getCell(`B${i}`).value = String(sheet.getCell(`B${i}`).value ?? "");
    sheet.getCell(`E${i}`).value = String(sheet.getCell(`E${i}`).value ?? "");
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = `payroll_${run.periodType}_${dateKey(run.periodStart)}.xlsx`;

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
