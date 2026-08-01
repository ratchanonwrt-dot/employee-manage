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

  const payable = run.lines.filter((l) => Number(l.totalPay) > 0);

  // Multiple employees sometimes share one bank account (a group receives it and
  // splits it themselves) — consolidate into a single transfer line so accounting
  // sends money once per account instead of several redundant transfers, with a
  // composition note so it's clear who the combined amount covers.
  const accountGroups = new Map<string, { bankName: string; bankAccountNumber: string; bankAccountName: string; total: number; members: string[] }>();
  const noAccountRows: { name: string; total: number }[] = [];
  for (const l of payable) {
    if (!l.employee.bankAccountNumber) {
      noAccountRows.push({ name: l.employeeName, total: Number(l.totalPay) });
      continue;
    }
    const key = l.employee.bankAccountNumber;
    const group = accountGroups.get(key) ?? {
      bankName: l.employee.bankName ?? "",
      bankAccountNumber: l.employee.bankAccountNumber,
      bankAccountName: l.employee.bankAccountName ?? "",
      total: 0,
      members: [],
    };
    group.total += Number(l.totalPay);
    group.members.push(`${l.employeeName} (${Number(l.totalPay).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`);
    accountGroups.set(key, group);
  }

  const header = ["ธนาคาร", "เลขบัญชี", "ชื่อบัญชี", "ยอดโอนรวม", "รายชื่อที่รวมในยอดนี้ (ถ้ามากกว่า 1 คน)"];
  const rows = [
    ...Array.from(accountGroups.values()).map((g) =>
      [g.bankName, g.bankAccountNumber, g.bankAccountName, g.total.toFixed(2), g.members.length > 1 ? g.members.join(" / ") : ""].map(csvField).join(",")
    ),
    ...noAccountRows.map((r) => ["", "", r.name, r.total.toFixed(2), "⚠ ยังไม่มีเลขบัญชี — กรอกก่อนโอน"].map(csvField).join(",")),
  ];
  const csv = "﻿" + [header.join(","), ...rows].join("\r\n");

  const filename = `payroll_${run.periodType}_${dateKey(run.periodStart)}.csv`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
