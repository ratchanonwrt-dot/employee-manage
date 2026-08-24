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
  branchId: z.string().optional(),
  employeeType: z.enum(["ROTATING", "FIXED", "PART_TIME"]).optional(),
  canWorkAlone: z.boolean().optional(),
  hasOwnVehicle: z.boolean().optional(),
  salary: z.number().min(0).nullable().optional(),
  isDailyRate: z.boolean().optional(),
  dailyRateAmount: z.number().min(0).nullable().optional(),
  socialSecurityEnabled: z.boolean().optional(),
  socialSecurityAmountPeriod1: z.number().min(0).nullable().optional(),
  socialSecurityAmountPeriod2: z.number().min(0).nullable().optional(),
  withholdingTaxEnabled: z.boolean().optional(),
  transportPerTrip: z.number().min(0).nullable().optional(),
  minDaysOffPerMonth: z.number().int().min(0).max(31).optional(),
  notes: z.string().optional(),
  allowedBranchIds: z.array(z.string()).optional(), // branches this person can be sent to, beyond their home branch
  roomId: z.string().optional(), // company dorm room — ROTATING only
  bankName: z.string().optional(),
  bankAccountNumber: z.string().optional(),
  bankAccountName: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const staff = await requirePermission("employee.create");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  const employeeType = parsed.data.employeeType ?? "ROTATING";
  if (parsed.data.roomId && employeeType !== "ROTATING") {
    return NextResponse.json({ error: "เฉพาะพนักงานหอ (ROTATING) เท่านั้นที่เข้าพักหอได้" }, { status: 400 });
  }

  const created = await prisma.$transaction(async (tx) => {
    const result = await tx.employee.create({
      data: {
        name: parsed.data.name,
        phone: parsed.data.phone,
        nationalId: parsed.data.nationalId,
        address: parsed.data.address,
        branchId: parsed.data.branchId,
        employeeType,
        canWorkAlone: parsed.data.canWorkAlone ?? false,
        hasOwnVehicle: parsed.data.hasOwnVehicle ?? false,
        salary: parsed.data.salary ?? undefined,
        isDailyRate: parsed.data.isDailyRate ?? false,
        dailyRateAmount: parsed.data.dailyRateAmount ?? undefined,
        socialSecurityEnabled: parsed.data.socialSecurityEnabled ?? false,
        socialSecurityAmountPeriod1: parsed.data.socialSecurityAmountPeriod1 ?? undefined,
        socialSecurityAmountPeriod2: parsed.data.socialSecurityAmountPeriod2 ?? undefined,
        withholdingTaxEnabled: parsed.data.withholdingTaxEnabled ?? false,
        transportPerTrip: parsed.data.transportPerTrip ?? undefined,
        minDaysOffPerMonth: parsed.data.minDaysOffPerMonth ?? 4,
        notes: parsed.data.notes,
        roomId: parsed.data.roomId,
        bankName: parsed.data.bankName,
        bankAccountNumber: parsed.data.bankAccountNumber,
        bankAccountName: parsed.data.bankAccountName,
      },
    });
    if (parsed.data.allowedBranchIds?.length) {
      await tx.employeeAllowedBranch.createMany({
        data: parsed.data.allowedBranchIds.map((branchId) => ({ employeeId: result.id, branchId })),
        skipDuplicates: true,
      });
    }
    const changes = diffEmployeeFields({}, parsed.data);
    await tx.employeeChangeLog.create({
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
