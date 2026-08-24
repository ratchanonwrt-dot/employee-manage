import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { parseHhMm, shiftWorkDate } from "@/lib/attendance";

const clockTime = z.string().regex(/^\d{1,2}:\d{2}$/, "เวลาต้องอยู่ในรูปแบบ HH:MM");

const schema = z.object({
  name: z.string().min(1).optional(),
  isActive: z.boolean().optional(),
  startTime: clockTime.optional(),
  endTime: clockTime.optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("factory.team.create");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  const existing = await prisma.factoryTeam.findUnique({ where: { id: params.id } });
  if (!existing) return NextResponse.json({ error: "ไม่พบทีมนี้" }, { status: 404 });

  const newStart = parsed.data.startTime ? parseHhMm(parsed.data.startTime) : null;
  const startChanged = parsed.data.startTime !== undefined && parsed.data.startTime !== existing.startTime;

  try {
    const team = await prisma.$transaction(async (tx) => {
      const updated = await tx.factoryTeam.update({ where: { id: params.id }, data: parsed.data });

      // Moving a team between day and night shifts changes which DAY its past
      // punches belong to — a 05:00 scan means "end of last night" for a night
      // team and "very early this morning" for a day team. Re-dating them here
      // keeps history consistent with the hours now on record, instead of
      // leaving a silent split between punches recorded before and after the
      // change.
      if (startChanged && newStart !== null) {
        const punches = await tx.factoryPunch.findMany({
          // Members with their own start time are left alone — the team's hours
          // are only a default, and overriding an override would silently undo
          // whatever HR set for that person.
          where: { employee: { teamId: params.id, shiftStartTime: null } },
          select: { id: true, at: true, workDate: true },
        });
        for (const punch of punches) {
          const corrected = shiftWorkDate(punch.at, newStart);
          if (corrected.getTime() !== punch.workDate.getTime()) {
            await tx.factoryPunch.update({ where: { id: punch.id }, data: { workDate: corrected } });
          }
        }
      }

      return updated;
    });

    return NextResponse.json({ ok: true, team });
  } catch {
    return NextResponse.json({ error: "ชื่อทีมนี้มีอยู่แล้ว" }, { status: 409 });
  }
}
