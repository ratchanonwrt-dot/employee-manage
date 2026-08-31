import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { diffEmployeeFields } from "@/lib/employeeAudit";

const schema = z.object({
  name: z.string().min(1),
  phone: z.string().optional(),
  nationalId: z.string().optional(),
  address: z.string().optional(),
  position: z.string().optional(), // free text, not an enum
  salary: z.number().min(0).nullable().optional(),
  isFreelance: z.boolean().optional(),
  socialSecurityEnabled: z.boolean().optional(),
  socialSecurityAmount: z.number().min(0).nullable().optional(),
  otherIncomeAmount: z.number().min(0).nullable().optional(),
  bankName: z.string().optional(),
  bankAccountNumber: z.string().optional(),
  bankAccountName: z.string().optional(),
  notes: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("office.employee.create");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  const created = await prisma.$transaction(async (tx) => {
    const result = await tx.officeEmployee.create({
      data: {
        name: parsed.data.name,
        phone: parsed.data.phone,
        nationalId: parsed.data.nationalId,
        address: parsed.data.address,
        position: parsed.data.position,
        salary: parsed.data.salary ?? undefined,
        isFreelance: parsed.data.isFreelance ?? false,
        socialSecurityEnabled: parsed.data.socialSecurityEnabled ?? false,
        socialSecurityAmount: parsed.data.socialSecurityAmount ?? undefined,
        otherIncomeAmount: parsed.data.otherIncomeAmount ?? undefined,
        bankName: parsed.data.bankName,
        bankAccountNumber: parsed.data.bankAccountNumber,
        bankAccountName: parsed.data.bankAccountName,
        notes: parsed.data.notes,
      },
    });
    const changes = diffEmployeeFields({}, parsed.data);
    await tx.officeEmployeeChangeLog.create({
      data: {
        employeeId: result.id,
        changedByUserId: staff.accountId,
        action: "CREATE",
        changes: changes as Prisma.InputJsonValue,
      },
    });
    return result;
  });
  return NextResponse.json({ ok: true, employeeId: created.id });
}
