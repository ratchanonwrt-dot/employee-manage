import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import { OFFICE_EMPLOYEE_FIELD_PERMISSION } from "@/lib/permissions";
import { diffEmployeeFields } from "@/lib/employeeAudit";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const schema = z.object({
  isActive: z.boolean().optional(),
  name: z.string().min(1).optional(),
  phone: z.string().nullable().optional(),
  nationalId: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  position: z.string().nullable().optional(),
  salaryEffectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), // first pay period the salary/daily-rate change applies to
  salary: z.number().min(0).nullable().optional(),
  isFreelance: z.boolean().optional(),
  socialSecurityEnabled: z.boolean().optional(),
  socialSecurityAmount: z.number().min(0).nullable().optional(),
  otherIncomeAmount: z.number().min(0).nullable().optional(),
  notes: z.string().nullable().optional(),
  bankName: z.string().nullable().optional(),
  bankAccountNumber: z.string().nullable().optional(),
  bankAccountName: z.string().nullable().optional(),
  hireDate: z.string().regex(DATE_RE).nullable().optional(),
  resignDate: z.string().regex(DATE_RE).nullable().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const target = await prisma.officeEmployee.findUnique({ where: { id: params.id } });
  if (!target) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const permissionMap = await getPermissionMap(staff.role);
  const canEdit = (field: string) => hasPermission(permissionMap, OFFICE_EMPLOYEE_FIELD_PERMISSION[field]);

  const data: Record<string, unknown> = {};
  if (parsed.data.isActive !== undefined && canEdit("isActive")) data.isActive = parsed.data.isActive;
  if (parsed.data.name !== undefined && canEdit("name")) data.name = parsed.data.name;
  if (parsed.data.phone !== undefined && canEdit("phone")) data.phone = parsed.data.phone;
  if (parsed.data.nationalId !== undefined && canEdit("nationalId")) data.nationalId = parsed.data.nationalId;
  if (parsed.data.address !== undefined && canEdit("address")) data.address = parsed.data.address;
  if (parsed.data.position !== undefined && canEdit("position")) data.position = parsed.data.position;
  if (parsed.data.salary !== undefined && canEdit("salary")) data.salary = parsed.data.salary;
  if (parsed.data.isFreelance !== undefined && canEdit("isFreelance")) data.isFreelance = parsed.data.isFreelance;
  if (parsed.data.socialSecurityEnabled !== undefined && canEdit("socialSecurityEnabled")) data.socialSecurityEnabled = parsed.data.socialSecurityEnabled;
  if (parsed.data.socialSecurityAmount !== undefined && canEdit("socialSecurityEnabled")) data.socialSecurityAmount = parsed.data.socialSecurityAmount;
  if (parsed.data.otherIncomeAmount !== undefined && canEdit("otherIncomeAmount")) data.otherIncomeAmount = parsed.data.otherIncomeAmount;
  if (parsed.data.notes !== undefined && canEdit("notes")) data.notes = parsed.data.notes;
  if (parsed.data.bankName !== undefined && canEdit("bankName")) data.bankName = parsed.data.bankName;
  if (parsed.data.bankAccountNumber !== undefined && canEdit("bankAccountNumber")) data.bankAccountNumber = parsed.data.bankAccountNumber;
  if (parsed.data.bankAccountName !== undefined && canEdit("bankAccountName")) data.bankAccountName = parsed.data.bankAccountName;
  if (parsed.data.hireDate !== undefined && canEdit("hireDate")) data.hireDate = parsed.data.hireDate ? new Date(`${parsed.data.hireDate}T00:00:00.000Z`) : null;
  if (parsed.data.resignDate !== undefined && canEdit("resignDate")) data.resignDate = parsed.data.resignDate ? new Date(`${parsed.data.resignDate}T00:00:00.000Z`) : null;

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "ไม่มีสิทธิ์แก้ไขข้อมูลที่ส่งมา" }, { status: 403 });
  }

  const effectiveHireDate = "hireDate" in data ? (data.hireDate as Date | null) : target.hireDate;
  const effectiveResignDate = "resignDate" in data ? (data.resignDate as Date | null) : target.resignDate;
  if (effectiveHireDate && effectiveResignDate && effectiveResignDate < effectiveHireDate) {
    return NextResponse.json({ error: "วันที่ลาออกต้องไม่ก่อนวันที่เริ่มงาน" }, { status: 400 });
  }

  const changes = diffEmployeeFields(target as unknown as Record<string, unknown>, data);

  let action: "UPDATE" | "RESIGN" | "RESTORE" = "UPDATE";
  if (changes.isActive?.to === false) action = "RESIGN";
  else if (changes.isActive?.to === true) action = "RESTORE";

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.officeEmployee.update({ where: { id: params.id }, data });
    if (Object.keys(changes).length) {
      await tx.officeEmployeeChangeLog.create({
        data: {
          employeeId: params.id,
          changedByUserId: staff.accountId,
          action,
          changes: changes as Prisma.InputJsonValue,
          // Only a salary change carries an effective period.
          effectiveFrom: "salary" in changes && parsed.data.salaryEffectiveFrom ? new Date(`${parsed.data.salaryEffectiveFrom}T00:00:00.000Z`) : null,
        },
      });
    }
    return result;
  });
  return NextResponse.json({ ok: true, employee: updated });
}
