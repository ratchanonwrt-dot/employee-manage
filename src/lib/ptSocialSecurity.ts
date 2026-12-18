import { prisma } from "@/lib/prisma";
import { dateKey, datesOfWeek } from "@/lib/shiftCoverage";
import { SOCIAL_SECURITY_PERIOD_MINIMUM_FROM } from "@/lib/payrollCalc";

// สัปดาห์ที่คร่อมสิ้นเดือนยังลงยอดในเดือนของวันสิ้นเดือนตามกติกา PT เดิม.
export function ptSocialSecurityMonth(weekDates: Date[]): string {
  const monthEnd = weekDates.find((date) => {
    const next = new Date(date.getTime() + 86400000);
    return next.getUTCMonth() !== date.getUTCMonth();
  });
  return dateKey(monthEnd ?? weekDates[weekDates.length - 1]).slice(0, 7);
}

export async function loadPtSocialSecurityAlreadyThisMonth(weekDates: Date[]): Promise<Map<string, number>> {
  const totals = new Map<string, number>();
  if (dateKey(weekDates[weekDates.length - 1]) < SOCIAL_SECURITY_PERIOD_MINIMUM_FROM) return totals;
  const month = ptSocialSecurityMonth(weekDates);
  const runs = await prisma.payrollRun.findMany({
    where: {
      periodType: "PART_TIME_WEEKLY",
      periodStart: { lt: weekDates[0] },
      periodEnd: { gte: new Date(`${month}-01T00:00:00.000Z`) },
    },
    select: { periodStart: true, lines: { select: { employeeId: true, socialSecurityDeduction: true } } },
  });
  // ใช้ยอดที่ปิดรอบจริง เพื่อไม่หักซ้ำหรือประมาณแทนตัวเลขที่พนักงานจ่ายไปแล้ว.
  for (const run of runs) {
    if (ptSocialSecurityMonth(datesOfWeek(dateKey(run.periodStart))) !== month) continue;
    for (const line of run.lines) {
      totals.set(line.employeeId, (totals.get(line.employeeId) ?? 0) + Number(line.socialSecurityDeduction));
    }
  }
  return totals;
}
