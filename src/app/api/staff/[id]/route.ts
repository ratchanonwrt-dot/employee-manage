import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma, PaymentChannel } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import { EMPLOYEE_FIELD_PERMISSION } from "@/lib/permissions";
import { diffEmployeeFields, diffBranchIdList } from "@/lib/employeeAudit";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK_TIME_RE = /^\d{1,2}:\d{2}$/;

const schema = z.object({
  isActive: z.boolean().optional(),
  name: z.string().min(1).optional(),
  phone: z.string().nullable().optional(),
  nationalId: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  branchId: z.string().nullable().optional(),
  employeeType: z.enum(["ROTATING", "FIXED", "PART_TIME"]).optional(),
  canWorkAlone: z.boolean().optional(),
  hasOwnVehicle: z.boolean().optional(),
  salaryEffectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), // first pay period the salary/daily-rate change applies to
  salary: z.number().min(0).nullable().optional(),
  isDailyRate: z.boolean().optional(),
  dailyRateAmount: z.number().min(0).nullable().optional(),
  socialSecurityEnabled: z.boolean().optional(),
  socialSecurityByWorkedDays: z.boolean().optional(),
  socialSecurityAmountPeriod1: z.number().min(0).nullable().optional(),
  socialSecurityAmountPeriod2: z.number().min(0).nullable().optional(),
  withholdingTaxEnabled: z.boolean().optional(),
  transportPerTrip: z.number().min(0).nullable().optional(),
  minDaysOffPerMonth: z.number().int().min(0).max(31).optional(),
  checkInStartTimeOverride: z.string().regex(CLOCK_TIME_RE, "เวลาต้องอยู่ในรูปแบบ HH:MM").nullable().optional(),
  notes: z.string().nullable().optional(),
  allowedBranchIds: z.array(z.string()).optional(), // replaces the whole set
  roomId: z.string().nullable().optional(), // company dorm room — ROTATING only
  bankName: z.string().nullable().optional(),
  bankAccountNumber: z.string().nullable().optional(),
  bankAccountName: z.string().nullable().optional(),
  paymentChannel: z.nativeEnum(PaymentChannel).optional(),
  // Required (and only kept) when paymentChannel is AGENT — see PaymentAgent.
  paymentAgentId: z.string().nullable().optional(),
  hireDate: z.string().regex(DATE_RE).nullable().optional(),
  resignDate: z.string().regex(DATE_RE).nullable().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const target = await prisma.employee.findUnique({
    where: { id: params.id },
    include: { allowedBranches: { select: { branchId: true } } },
  });
  if (!target) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const permissionMap = await getPermissionMap(staff.role);
  const canEdit = (field: string) => hasPermission(permissionMap, EMPLOYEE_FIELD_PERMISSION[field]);

  const data: Record<string, unknown> = {};
  if (parsed.data.isActive !== undefined && canEdit("isActive")) data.isActive = parsed.data.isActive;
  if (parsed.data.name !== undefined && canEdit("name")) data.name = parsed.data.name;
  if (parsed.data.phone !== undefined && canEdit("phone")) data.phone = parsed.data.phone;
  if (parsed.data.nationalId !== undefined && canEdit("nationalId")) data.nationalId = parsed.data.nationalId;
  if (parsed.data.address !== undefined && canEdit("address")) data.address = parsed.data.address;
  if (parsed.data.employeeType !== undefined && canEdit("employeeType")) data.employeeType = parsed.data.employeeType;
  if (parsed.data.canWorkAlone !== undefined && canEdit("canWorkAlone")) data.canWorkAlone = parsed.data.canWorkAlone;
  if (parsed.data.hasOwnVehicle !== undefined && canEdit("hasOwnVehicle")) data.hasOwnVehicle = parsed.data.hasOwnVehicle;
  if (parsed.data.salary !== undefined && canEdit("salary")) data.salary = parsed.data.salary;
  if (parsed.data.isDailyRate !== undefined && canEdit("dailyRate")) data.isDailyRate = parsed.data.isDailyRate;
  if (parsed.data.dailyRateAmount !== undefined && canEdit("dailyRate")) data.dailyRateAmount = parsed.data.dailyRateAmount;
  if (parsed.data.socialSecurityEnabled !== undefined && canEdit("socialSecurityEnabled")) data.socialSecurityEnabled = parsed.data.socialSecurityEnabled;
  if (parsed.data.socialSecurityByWorkedDays !== undefined && canEdit("socialSecurityEnabled")) data.socialSecurityByWorkedDays = parsed.data.socialSecurityByWorkedDays;
  if (parsed.data.socialSecurityAmountPeriod1 !== undefined && canEdit("socialSecurityEnabled")) data.socialSecurityAmountPeriod1 = parsed.data.socialSecurityAmountPeriod1;
  if (parsed.data.socialSecurityAmountPeriod2 !== undefined && canEdit("socialSecurityEnabled")) data.socialSecurityAmountPeriod2 = parsed.data.socialSecurityAmountPeriod2;
  if (parsed.data.withholdingTaxEnabled !== undefined && canEdit("withholdingTaxEnabled")) data.withholdingTaxEnabled = parsed.data.withholdingTaxEnabled;
  if (parsed.data.transportPerTrip !== undefined && canEdit("transportPerTrip")) data.transportPerTrip = parsed.data.transportPerTrip;
  if (parsed.data.minDaysOffPerMonth !== undefined && canEdit("minDaysOffPerMonth")) data.minDaysOffPerMonth = parsed.data.minDaysOffPerMonth;
  if (parsed.data.checkInStartTimeOverride !== undefined && canEdit("checkInStartTimeOverride")) data.checkInStartTimeOverride = parsed.data.checkInStartTimeOverride;
  if (parsed.data.notes !== undefined && canEdit("notes")) data.notes = parsed.data.notes;
  if (parsed.data.branchId !== undefined && canEdit("branchId")) data.branchId = parsed.data.branchId;
  if (parsed.data.roomId !== undefined && canEdit("roomId")) data.roomId = parsed.data.roomId;
  if (parsed.data.bankName !== undefined && canEdit("bankName")) data.bankName = parsed.data.bankName;
  if (parsed.data.bankAccountNumber !== undefined && canEdit("bankAccountNumber")) data.bankAccountNumber = parsed.data.bankAccountNumber;
  if (parsed.data.bankAccountName !== undefined && canEdit("bankAccountName")) data.bankAccountName = parsed.data.bankAccountName;
  if (parsed.data.paymentChannel !== undefined && canEdit("paymentChannel")) {
    data.paymentChannel = parsed.data.paymentChannel;
    // The agent link only means something for AGENT; any other channel clears it,
    // so a stale link can never silently redirect someone's pay.
    if (parsed.data.paymentChannel === "AGENT") {
      const agent = parsed.data.paymentAgentId
        ? await prisma.paymentAgent.findUnique({ where: { id: parsed.data.paymentAgentId }, select: { id: true, isActive: true } })
        : null;
      if (!agent) return NextResponse.json({ error: "กรุณาเลือกตัวแทนรับเงินโอน" }, { status: 400 });
      if (!agent.isActive && agent.id !== target.paymentAgentId) {
        return NextResponse.json({ error: "ตัวแทนรับเงินโอนนี้ปิดใช้งานแล้ว" }, { status: 400 });
      }
      data.paymentAgentId = agent.id;
    } else {
      data.paymentAgentId = null;
    }
  }
  if (parsed.data.hireDate !== undefined && canEdit("hireDate")) data.hireDate = parsed.data.hireDate ? new Date(`${parsed.data.hireDate}T00:00:00.000Z`) : null;
  if (parsed.data.resignDate !== undefined && canEdit("resignDate")) data.resignDate = parsed.data.resignDate ? new Date(`${parsed.data.resignDate}T00:00:00.000Z`) : null;

  const canEditAllowedBranches = parsed.data.allowedBranchIds !== undefined && canEdit("allowedBranchIds");

  if (Object.keys(data).length === 0 && !canEditAllowedBranches) {
    return NextResponse.json({ error: "ไม่มีสิทธิ์แก้ไขข้อมูลที่ส่งมา" }, { status: 403 });
  }

  const effectiveHireDate = "hireDate" in data ? (data.hireDate as Date | null) : target.hireDate;
  const effectiveResignDate = "resignDate" in data ? (data.resignDate as Date | null) : target.resignDate;
  if (effectiveHireDate && effectiveResignDate && effectiveResignDate < effectiveHireDate) {
    return NextResponse.json({ error: "วันที่ลาออกต้องไม่ก่อนวันที่เริ่มงาน" }, { status: 400 });
  }

  // Company dorm rooms are only for ROTATING ("หอ") employees.
  const finalEmployeeType = (data.employeeType as string | undefined) ?? target.employeeType;
  const finalRoomId = "roomId" in data ? data.roomId : target.roomId;
  if (finalRoomId && finalEmployeeType !== "ROTATING") {
    return NextResponse.json({ error: "เฉพาะพนักงานหอ (ROTATING) เท่านั้นที่เข้าพักหอได้" }, { status: 400 });
  }

  const isBranchTransfer = "branchId" in data && data.branchId !== target.branchId;

  const changes = diffEmployeeFields(target as unknown as Record<string, unknown>, data);
  if (canEditAllowedBranches) {
    const branchListDiff = diffBranchIdList(
      target.allowedBranches.map((b) => b.branchId),
      parsed.data.allowedBranchIds!,
    );
    if (branchListDiff) changes.allowedBranchIds = branchListDiff;
  }

  let action: "UPDATE" | "RESIGN" | "RESTORE" = "UPDATE";
  if (changes.isActive?.to === false) action = "RESIGN";
  else if (changes.isActive?.to === true) action = "RESTORE";

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.employee.update({ where: { id: params.id }, data });
    if (isBranchTransfer) {
      await tx.staffTransferLog.create({
        data: {
          employeeId: params.id,
          fromBranchId: target.branchId,
          toBranchId: data.branchId as string | null,
          changedByUserId: staff.accountId,
        },
      });
    }
    if (canEditAllowedBranches) {
      await tx.employeeAllowedBranch.deleteMany({ where: { employeeId: params.id } });
      if (parsed.data.allowedBranchIds!.length) {
        await tx.employeeAllowedBranch.createMany({
          data: parsed.data.allowedBranchIds!.map((branchId) => ({ employeeId: params.id, branchId })),
          skipDuplicates: true,
        });
      }
    }
    if (Object.keys(changes).length) {
      // Only a pay-figure change carries an effective period — for anything
      // else the field is meaningless and stays null.
      const paysChanged = "salary" in changes || "dailyRateAmount" in changes;
      await tx.employeeChangeLog.create({
        data: {
          employeeId: params.id,
          changedByUserId: staff.accountId,
          action,
          changes: changes as Prisma.InputJsonValue,
          effectiveFrom: paysChanged && parsed.data.salaryEffectiveFrom ? new Date(`${parsed.data.salaryEffectiveFrom}T00:00:00.000Z`) : null,
        },
      });
    }
    return result;
  });
  return NextResponse.json({ ok: true, employee: updated });
}
