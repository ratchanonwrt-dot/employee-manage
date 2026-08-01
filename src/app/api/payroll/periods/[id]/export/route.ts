import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { dateKey } from "@/lib/shiftCoverage";

function csvField(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("payroll.period.close");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const run = await prisma.payrollRun.findUnique({
    where: { id: params.id },
    include: { lines: { include: { employee: { select: { bankName: true, bankAccountNumber: true, bankAccountName: true } } } } },
  });
  if (!run) return NextResponse.json({ error: "ไม่พบรอบจ่ายเงินเดือน" }, { status: 404 });

  const header = ["ชื่อ-นามสกุล", "ธนาคาร", "เลขบัญชี", "ชื่อบัญชี", "ยอดโอน"];
  const rows = run.lines
    .filter((l) => Number(l.totalPay) > 0)
    .map((l) =>
      [
        l.employeeName,
        l.employee.bankName ?? "",
        l.employee.bankAccountNumber ?? "",
        l.employee.bankAccountName ?? l.employeeName,
        Number(l.totalPay).toFixed(2),
      ]
        .map(csvField)
        .join(",")
    );
  const csv = "﻿" + [header.join(","), ...rows].join("\r\n");

  const filename = `payroll_${run.periodType}_${dateKey(run.periodStart)}.csv`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
