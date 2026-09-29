import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/rolePermissions";
import { loadPayToDirectory } from "@/lib/bankDirectory";

/** บัญชีปลายทางของพนักงานทุกคน สำหรับหน้าสรุปเงินเดือน — เลขบัญชีเป็นข้อมูลอ่อนไหวเท่ากับ
 * ไฟล์โอนเงิน จึงใช้สิทธิ์เดียวกับการ Export (payroll.period.close); คนไม่มีสิทธิ์ได้ 403
 * และหน้าสรุปจะแสดงแค่ชื่อ + ยอดเหมือนเดิม. */
export async function GET() {
  const staff = await requirePermission("payroll.period.close");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });
  const dir = await loadPayToDirectory();
  return NextResponse.json({ accounts: Object.fromEntries(dir) });
}
