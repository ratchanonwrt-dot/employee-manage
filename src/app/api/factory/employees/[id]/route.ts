import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma, PaymentChannel } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import { FACTORY_EMPLOYEE_FIELD_PERMISSION } from "@/lib/permissions";
import { diffEmployeeFields } from "@/lib/employeeAudit";
import { resolveFactoryShift, shiftWorkDate } from "@/lib/attendance";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const schema = z.object({
  isActive: z.boolean().optional(),
  name: z.string().min(1).optional(),
  phone: z.string().nullable().optional(),
  nationalId: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  position: z.enum(["PACKING", "MACHINE", "STOCK", "RECIPE", "OFFICER"]).nullable().optional(),
  salaryEffectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), // first pay period the salary/daily-rate change applies to
  salary: z.number().min(0).nullable().optional(),
  socialSecurityEnabled: z.boolean().optional(),
  socialSecurityAmountPeriod1: z.number().min(0).nullable().optional(),
  socialSecurityAmountPeriod2: z.number().min(0).nullable().optional(),
  withholdingTaxEnabled: z.boolean().optional(),
  otHourlyRate: z.number().min(0).nullable().optional(),
  scannerUserId: z.string().max(40).nullable().optional(),
  shiftStartTime: z.string().regex(/^\d{1,2}:\d{2}$/, "เวลาต้องอยู่ในรูปแบบ HH:MM").nullable().optional(),
  shiftEndTime: z.string().regex(/^\d{1,2}:\d{2}$/, "เวลาต้องอยู่ในรูปแบบ HH:MM").nullable().optional(),
  roomId: z.string().nullable().optional(),
  teamId: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  paymentChannel: z.nativeEnum(PaymentChannel).optional(),
  // Required (and only kept) when paymentChannel is AGENT — see PaymentAgent.
  paymentAgentId: z.string().nullable().optional(),
  bankName: z.string().nullable().optional(),
  bankAccountNumber: z.string().nullable().optional(),
  bankAccountName: z.string().nullable().optional(),
  hireDate: z.string().regex(DATE_RE).nullable().optional(),
  resignDate: z.string().regex(DATE_RE).nullable().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaff();
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const target = await prisma.factoryEmployee.findUnique({ where: { id: params.id } });
  if (!target) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  const permissionMap = await getPermissionMap(staff.role);
  const canEdit = (field: string) => hasPermission(permissionMap, FACTORY_EMPLOYEE_FIELD_PERMISSION[field]);

  const data: Record<string, unknown> = {};
  if (parsed.data.isActive !== undefined && canEdit("isActive")) data.isActive = parsed.data.isActive;
  if (parsed.data.name !== undefined && canEdit("name")) data.name = parsed.data.name;
  if (parsed.data.phone !== undefined && canEdit("phone")) data.phone = parsed.data.phone;
  if (parsed.data.nationalId !== undefined && canEdit("nationalId")) data.nationalId = parsed.data.nationalId;
  if (parsed.data.address !== undefined && canEdit("address")) data.address = parsed.data.address;
  if (parsed.data.position !== undefined && canEdit("position")) data.position = parsed.data.position;
  if (parsed.data.salary !== undefined && canEdit("salary")) data.salary = parsed.data.salary;
  if (parsed.data.socialSecurityEnabled !== undefined && canEdit("socialSecurityEnabled")) data.socialSecurityEnabled = parsed.data.socialSecurityEnabled;
  if (parsed.data.socialSecurityAmountPeriod1 !== undefined && canEdit("socialSecurityEnabled")) data.socialSecurityAmountPeriod1 = parsed.data.socialSecurityAmountPeriod1;
  if (parsed.data.socialSecurityAmountPeriod2 !== undefined && canEdit("socialSecurityEnabled")) data.socialSecurityAmountPeriod2 = parsed.data.socialSecurityAmountPeriod2;
  if (parsed.data.withholdingTaxEnabled !== undefined && canEdit("withholdingTaxEnabled")) data.withholdingTaxEnabled = parsed.data.withholdingTaxEnabled;
  if (parsed.data.otHourlyRate !== undefined && canEdit("otHourlyRate")) data.otHourlyRate = parsed.data.otHourlyRate;
  if (parsed.data.scannerUserId !== undefined && canEdit("scannerUserId")) {
    data.scannerUserId = parsed.data.scannerUserId?.trim() || null;
  }
  if (parsed.data.shiftStartTime !== undefined && canEdit("shiftStartTime")) {
    data.shiftStartTime = parsed.data.shiftStartTime || null;
  }
  if (parsed.data.shiftEndTime !== undefined && canEdit("shiftEndTime")) {
    data.shiftEndTime = parsed.data.shiftEndTime || null;
  }
  if (parsed.data.roomId !== undefined && canEdit("roomId")) data.roomId = parsed.data.roomId;
  if (parsed.data.teamId !== undefined && canEdit("teamId")) data.teamId = parsed.data.teamId;
  if (parsed.data.notes !== undefined && canEdit("notes")) data.notes = parsed.data.notes;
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

  // scannerUserId is unique in the DB; check it here so a re-used enrollment
  // number comes back as an explanation instead of a 500.
  const newScannerId = "scannerUserId" in data ? (data.scannerUserId as string | null) : undefined;
  if (newScannerId) {
    const clash = await prisma.factoryEmployee.findUnique({ where: { scannerUserId: newScannerId } });
    if (clash && clash.id !== params.id) {
      return NextResponse.json({ error: `รหัสสแกนนี้ผูกกับ ${clash.name} อยู่แล้ว` }, { status: 400 });
    }
  }

  const changes = diffEmployeeFields(target as unknown as Record<string, unknown>, data);

  let action: "UPDATE" | "RESIGN" | "RESTORE" = "UPDATE";
  if (changes.isActive?.to === false) action = "RESIGN";
  else if (changes.isActive?.to === true) action = "RESTORE";

  // Anything that moves this person's shift start also moves the boundary
  // between one work day and the next FOR THEM — which is why both the "claim
  // orphaned punches" and "re-date existing punches" steps below need the hours
  // that will be in effect after this update, not the ones before it.
  const shiftStartChanged =
    ("shiftStartTime" in data && data.shiftStartTime !== target.shiftStartTime) ||
    ("teamId" in data && data.teamId !== target.teamId);

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.factoryEmployee.update({ where: { id: params.id }, data });

    const teamId = ("teamId" in data ? (data.teamId as string | null) : target.teamId) ?? null;
    const team = teamId ? await tx.factoryTeam.findUnique({ where: { id: teamId } }) : null;
    const { startMinutes } = resolveFactoryShift({
      shiftStartTime: "shiftStartTime" in data ? (data.shiftStartTime as string | null) : target.shiftStartTime,
      shiftEndTime: "shiftEndTime" in data ? (data.shiftEndTime as string | null) : target.shiftEndTime,
      team,
    });

    // Punches that arrived before anyone mapped this enrollment number were
    // parked with employeeId null — mapping it now claims them, so the day HR
    // sets this up they don't lose the punches from the days before.
    //
    // Their workDate is recomputed rather than kept: an unclaimed punch was
    // dated with the day-shift rule because nothing knew whose it was, and for
    // a night worker that puts the 05:00 punch-out on the wrong day.
    if (newScannerId) {
      const orphans = await tx.factoryPunch.findMany({
        where: { scannerUserId: newScannerId, employeeId: null },
        select: { id: true, at: true },
      });
      for (const punch of orphans) {
        await tx.factoryPunch.update({
          where: { id: punch.id },
          data: { employeeId: params.id, workDate: shiftWorkDate(punch.at, startMinutes) },
        });
      }
    }

    // Changing someone's own hours moves the boundary between one work day and
    // the next for them, so their existing punches are re-dated to match —
    // otherwise history would be split between the old and new rule with
    // nothing on screen to say which is which.
    if (shiftStartChanged) {
      const own = await tx.factoryPunch.findMany({
        where: { employeeId: params.id },
        select: { id: true, at: true, workDate: true },
      });
      for (const punch of own) {
        const corrected = shiftWorkDate(punch.at, startMinutes);
        if (corrected.getTime() !== punch.workDate.getTime()) {
          await tx.factoryPunch.update({ where: { id: punch.id }, data: { workDate: corrected } });
        }
      }
    }
    if (Object.keys(changes).length) {
      await tx.factoryEmployeeChangeLog.create({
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
