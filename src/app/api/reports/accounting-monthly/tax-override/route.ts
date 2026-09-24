import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { isFinalPeriodClosed, type TaxOverrideCategory } from "@/lib/monthlyTaxOverride";

/** ตั้ง/ลบภาษีหัก ณ ที่จ่ายทั้งเดือนของพนักงานหนึ่งคนจากหน้ารายงานภงด.1. ค่านี้ถูกใช้ตอนคำนวณ
 * เงินเดือน (หักจริง) ไม่ใช่แค่ในรายงาน จึงแก้ได้เฉพาะตอนรอบสุดท้ายของเดือนยังไม่ปิด — ถ้าปิดแล้ว
 * เงินถูกจ่าย/โอนไปตามตัวเลขเดิม การแก้ตรงนี้จะทำให้ยอดยื่นกับยอดที่หักจริงไม่ตรงกัน. */

const keySchema = z.object({
  employeeCategory: z.enum(["branch", "factory", "office"]),
  employeeId: z.string().min(1),
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
});

const postSchema = keySchema.extend({
  withholdingTax: z.number().min(0),
  note: z.string().max(200).optional(),
});

async function employeeName(category: TaxOverrideCategory, employeeId: string): Promise<{ name: string } | { error: string }> {
  if (category === "branch") {
    const e = await prisma.employee.findUnique({ where: { id: employeeId }, select: { name: true, employeeType: true } });
    if (!e) return { error: "ไม่พบพนักงาน" };
    // Part-time จ่ายรายสัปดาห์ ไม่มีรอบเดือน — ยังไม่มีที่ให้หักภาษีทั้งเดือนก้อนเดียว
    if (e.employeeType === "PART_TIME") return { error: "พนักงาน Part-time ยังตั้งภาษีเองรายเดือนไม่ได้" };
    return { name: e.name };
  }
  if (category === "factory") {
    const e = await prisma.factoryEmployee.findUnique({ where: { id: employeeId }, select: { name: true } });
    return e ? { name: e.name } : { error: "ไม่พบพนักงาน" };
  }
  const e = await prisma.officeEmployee.findUnique({ where: { id: employeeId }, select: { name: true } });
  return e ? { name: e.name } : { error: "ไม่พบพนักงาน" };
}

const CLOSED_ERROR = "ปิดรอบสุดท้ายของเดือนนี้แล้ว (จ่ายเงินไปตามยอดเดิม) — ต้องยกเลิกการปิดรอบก่อน แล้วค่อยปรับภาษีและปิดรอบใหม่";

export async function POST(req: NextRequest) {
  const staff = await requirePermission("report.accountingMonthly.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const { employeeCategory, employeeId, year, month, withholdingTax, note } = parsed.data;

  if (await isFinalPeriodClosed(employeeCategory, year, month)) return NextResponse.json({ error: CLOSED_ERROR }, { status: 409 });
  const who = await employeeName(employeeCategory, employeeId);
  if ("error" in who) return NextResponse.json({ error: who.error }, { status: 400 });

  const entry = await prisma.monthlyTaxOverride.upsert({
    where: { employeeCategory_employeeId_year_month: { employeeCategory, employeeId, year, month } },
    create: { employeeCategory, employeeId, employeeName: who.name, year, month, withholdingTax, note: note?.trim() || null, enteredByUserId: staff.accountId },
    update: { employeeName: who.name, withholdingTax, note: note?.trim() || null, enteredByUserId: staff.accountId },
  });
  return NextResponse.json({ ok: true, entry: { ...entry, withholdingTax: Number(entry.withholdingTax) } });
}

export async function DELETE(req: NextRequest) {
  const staff = await requirePermission("report.accountingMonthly.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const parsed = keySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const { employeeCategory, year, month } = parsed.data;

  if (await isFinalPeriodClosed(employeeCategory, year, month)) return NextResponse.json({ error: CLOSED_ERROR }, { status: 409 });
  await prisma.monthlyTaxOverride
    .delete({ where: { employeeCategory_employeeId_year_month: parsed.data } })
    .catch(() => null); // ไม่มีอยู่แล้ว — ถือว่าสำเร็จ
  return NextResponse.json({ ok: true });
}
