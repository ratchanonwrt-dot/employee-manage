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
  // Only meaningful for Crepe Team members — Candy/Office Team members don't pick one.
  position: z.enum(["PACKING", "MACHINE", "STOCK", "RECIPE", "OFFICER"]).optional(),
  salary: z.number().min(0).nullable().optional(),
  socialSecurityEnabled: z.boolean().optional(),
  socialSecurityAmountPeriod1: z.number().min(0).nullable().optional(),
  socialSecurityAmountPeriod2: z.number().min(0).nullable().optional(),
  withholdingTaxEnabled: z.boolean().optional(),
  otHourlyRate: z.number().min(0).nullable().optional(),
  roomId: z.string().optional(),
  teamId: z.string().optional(),
  notes: z.string().optional(),
  bankName: z.string().optional(),
  bankAccountNumber: z.string().optional(),
  bankAccountName: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("factory.employee.create");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  const created = await prisma.$transaction(async (tx) => {
    const result = await tx.factoryEmployee.create({
      data: {
        name: parsed.data.name,
        phone: parsed.data.phone,
        nationalId: parsed.data.nationalId,
        address: parsed.data.address,
        position: parsed.data.position,
        salary: parsed.data.salary ?? undefined,
        socialSecurityEnabled: parsed.data.socialSecurityEnabled ?? false,
        socialSecurityAmountPeriod1: parsed.data.socialSecurityAmountPeriod1 ?? undefined,
        socialSecurityAmountPeriod2: parsed.data.socialSecurityAmountPeriod2 ?? undefined,
        withholdingTaxEnabled: parsed.data.withholdingTaxEnabled ?? false,
        otHourlyRate: parsed.data.otHourlyRate ?? undefined,
        roomId: parsed.data.roomId,
        teamId: parsed.data.teamId,
        notes: parsed.data.notes,
        bankName: parsed.data.bankName,
        bankAccountNumber: parsed.data.bankAccountNumber,
        bankAccountName: parsed.data.bankAccountName,
      },
    });
    const changes = diffEmployeeFields({}, parsed.data);
    await tx.factoryEmployeeChangeLog.create({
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
