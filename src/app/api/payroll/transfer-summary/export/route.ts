import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { PAYMENT_CHANNEL_LABEL, PAYMENT_CHANNEL_ACCOUNT_HOLDER_NAME } from "@/lib/paymentChannel";
import type { PaymentChannel } from "@prisma/client";
import { bankLabel } from "@/lib/bankDirectory";

const MONTH_RE = /^\d{4}-\d{2}$/;

interface TransferEntry {
  name: string;
  category: "สาขา" | "โรงงาน";
  totalPay: number;
  paymentChannel: PaymentChannel;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
}

/** Combined branch+factory bank-transfer file for one pay period — the two
 * categories pay on the same dates (20th/5th) and can share a PaymentChannel
 * account (e.g. "บัญชี Floy" collects for people in both), so finance needs
 * ONE file with the cross-category totals already merged, not two separate
 * exports they'd have to reconcile by hand. Only works once BOTH categories'
 * runs for this period are actually closed — this reads the frozen line
 * amounts, never a live recompute, same as the single-category export. */
export async function GET(req: NextRequest) {
  const staff = await requirePermission("payroll.period.close");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const month = req.nextUrl.searchParams.get("month") ?? "";
  const periodParam = req.nextUrl.searchParams.get("period");
  if (!MONTH_RE.test(month) || (periodParam !== "1" && periodParam !== "2")) {
    return NextResponse.json({ error: "กรุณาระบุ month (YYYY-MM) และ period (1 หรือ 2)" }, { status: 400 });
  }

  const [y, m] = month.split("-").map(Number);
  const periodStart = periodParam === "1" ? new Date(Date.UTC(y, m - 1, 1)) : new Date(Date.UTC(y, m - 1, 16));
  const branchPeriodType = periodParam === "1" ? ("BRANCH_PERIOD_1" as const) : ("BRANCH_PERIOD_2" as const);
  const factoryPeriodType = periodParam === "1" ? ("FACTORY_PERIOD_1" as const) : ("FACTORY_PERIOD_2" as const);

  const [branchRun, factoryRun] = await Promise.all([
    prisma.payrollRun.findUnique({
      where: { periodType_periodStart: { periodType: branchPeriodType, periodStart } },
      include: { lines: { include: { employee: { select: { bankName: true, bankAccountNumber: true, bankAccountName: true, paymentChannel: true } } } } },
    }),
    prisma.payrollRun.findUnique({
      where: { periodType_periodStart: { periodType: factoryPeriodType, periodStart } },
      include: { factoryLines: { include: { employee: { select: { bankName: true, bankAccountNumber: true, bankAccountName: true, paymentChannel: true } } } } },
    }),
  ]);

  const missing: string[] = [];
  if (!branchRun) missing.push("สาขา");
  if (!factoryRun) missing.push("โรงงาน");
  if (missing.length > 0) {
    return NextResponse.json(
      { error: `ต้องปิดรอบให้ครบทั้งสาขาและโรงงานก่อนถึง Export ไฟล์รวมได้ — ยังไม่ปิดรอบ: ${missing.join(", ")}`, missing },
      { status: 409 }
    );
  }

  const entries: TransferEntry[] = [
    ...branchRun!.lines
      .filter((l) => Number(l.totalPay) > 0)
      .map((l): TransferEntry => ({
        name: l.employeeName,
        category: "สาขา",
        totalPay: Number(l.totalPay),
        paymentChannel: l.employee.paymentChannel,
        bankName: l.employee.bankName,
        bankAccountNumber: l.employee.bankAccountNumber,
        bankAccountName: l.employee.bankAccountName,
      })),
    ...factoryRun!.factoryLines
      .filter((l) => Number(l.totalPay) > 0)
      .map((l): TransferEntry => ({
        name: l.employeeName,
        category: "โรงงาน",
        totalPay: Number(l.totalPay),
        paymentChannel: l.employee.paymentChannel,
        bankName: l.employee.bankName,
        bankAccountNumber: l.employee.bankAccountNumber,
        bankAccountName: l.employee.bankAccountName,
      })),
  ];

  const workbook = new ExcelJS.Workbook();

  // Sheet 1: individual own-account transfers — one row = one real transfer,
  // branch and factory merged into the same list.
  const individualSheet = workbook.addWorksheet("โอนรายคน");
  individualSheet.columns = [
    { header: "ชื่อ", key: "name", width: 26 },
    { header: "ธนาคาร", key: "bankName", width: 24 },
    { header: "เลขบัญชี", key: "bankAccountNumber", width: 18, style: { numFmt: "@" } },
    { header: "ชื่อบัญชี", key: "bankAccountName", width: 26 },
    { header: "หมวด", key: "category", width: 10 },
    { header: "ยอดโอน", key: "totalPay", width: 14 },
  ];
  individualSheet.getRow(1).font = { bold: true };
  const individuals = entries.filter((e) => e.paymentChannel === "OWN_ACCOUNT").sort((a, b) => a.name.localeCompare(b.name, "th"));
  for (const e of individuals) {
    individualSheet.addRow({
      name: e.name,
      category: e.category,
      bankName: bankLabel(e.bankName),
      bankAccountNumber: e.bankAccountNumber ?? "⚠ ยังไม่มีเลขบัญชี",
      bankAccountName: e.bankAccountName ?? "",
      totalPay: Number(e.totalPay.toFixed(2)),
    });
  }
  // เลขบัญชียาวเกินความแม่นยำของ Excel และมักขึ้นต้นด้วย 0 — ล็อกเป็นข้อความจริงๆ
  // กันไว้อีกชั้น เผื่อ Excel ยังพยายามตีความเป็นตัวเลขตอนเปิดไฟล์ (ดูของเดิมที่
  // /api/payroll/periods/[id]/export)
  for (let i = 2; i <= individualSheet.rowCount; i++) {
    const cell = individualSheet.getRow(i).getCell("bankAccountNumber");
    cell.value = String(cell.value ?? "");
  }

  // Sheet 2: shared channels (CASH + the named coworker accounts) — one row
  // per channel with the branch+factory total already combined, matching the
  // on-screen "สรุปยอดโอนตามช่องทางรับเงิน" table on /payroll/summary. Each
  // named channel's actual bank account is looked up live from that person's
  // own employee record (they're real people with OWN_ACCOUNT bank details on
  // file) so whoever transfers doesn't have to go find the number separately.
  const channelSheet = workbook.addWorksheet("โอนรวมตามช่องทาง");
  channelSheet.columns = [
    { header: "ช่องทาง", key: "channel", width: 32 },
    { header: "ธนาคาร", key: "bankName", width: 16 },
    { header: "เลขบัญชี", key: "bankAccountNumber", width: 18, style: { numFmt: "@" } },
    { header: "ชื่อบัญชี", key: "bankAccountName", width: 26 },
    { header: "จำนวนคน", key: "count", width: 10 },
    { header: "รายชื่อ (หมวด)", key: "names", width: 60 },
    { header: "ยอดรวมที่ต้องเตรียม", key: "total", width: 18 },
  ];
  channelSheet.getRow(1).font = { bold: true };
  const groups = new Map<PaymentChannel, { names: string[]; total: number }>();
  for (const e of entries) {
    if (e.paymentChannel === "OWN_ACCOUNT") continue;
    const g = groups.get(e.paymentChannel) ?? { names: [], total: 0 };
    g.names.push(`${e.name} (${e.category})`);
    g.total += e.totalPay;
    groups.set(e.paymentChannel, g);
  }
  for (const [channel, g] of groups) {
    const holderName = PAYMENT_CHANNEL_ACCOUNT_HOLDER_NAME[channel];
    const holder = holderName
      ? (await prisma.employee.findFirst({ where: { name: { contains: holderName } }, select: { bankName: true, bankAccountNumber: true, bankAccountName: true } })) ??
        (await prisma.factoryEmployee.findFirst({ where: { name: { contains: holderName } }, select: { bankName: true, bankAccountNumber: true, bankAccountName: true } }))
      : null;
    channelSheet.addRow({
      channel: PAYMENT_CHANNEL_LABEL[channel],
      bankName: bankLabel(holder?.bankName),
      bankAccountNumber: holder?.bankAccountNumber ?? (holderName ? "⚠ ยังไม่มีเลขบัญชี" : ""),
      bankAccountName: holder?.bankAccountName?.trim() || (holderName ?? ""),
      count: g.names.length,
      names: g.names.join(", "),
      total: Number(g.total.toFixed(2)),
    });
  }
  for (let i = 2; i <= channelSheet.rowCount; i++) {
    channelSheet.getCell(`C${i}`).value = String(channelSheet.getCell(`C${i}`).value ?? "");
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = `payroll_transfer_summary_${month}_period${periodParam}.xlsx`;

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
