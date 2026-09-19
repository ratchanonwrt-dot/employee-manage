import Link from "next/link";
import { prisma } from "@/lib/prisma";

const RECENT_DAYS = 7;

/** "A new shop just appeared" — shown app-wide for a week after the POS sync
 * auto-creates a branch, because that branch still has default hours/headcount
 * and no staff assigned; without a nudge it would quietly sit half-configured
 * until the first payroll run exposed it. */
export default async function PosBranchNotice() {
  const since = new Date(Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000);
  const fresh = await prisma.branch.findMany({
    where: { posSyncedAt: { not: null }, createdAt: { gte: since } },
    select: { code: true, name: true },
    orderBy: { createdAt: "desc" },
  });
  if (fresh.length === 0) return null;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-sky-300 bg-sky-50 px-4 py-3">
      <span className="text-xl">🏬</span>
      <p className="flex-1 text-sm font-bold text-sky-900">
        สาขาใหม่จาก POS/IMS ถูกเพิ่มให้อัตโนมัติแล้ว: {fresh.map((b) => `${b.name} (${b.code})`).join(", ")} — ยังใช้ค่าเริ่มต้นอยู่ ไปตั้งเวลาเปิดร้าน จำนวนคนต่อวัน ค่ารถ และไอดีเช็คอิน
      </p>
      <Link href="/branches" className="rounded-full bg-sky-600 px-4 py-2 text-sm font-extrabold text-white shadow-sm hover:bg-sky-700">
        ตั้งค่าสาขา
      </Link>
    </div>
  );
}
