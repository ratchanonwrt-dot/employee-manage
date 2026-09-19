import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/rolePermissions";
import { syncBranchesFromPos } from "@/lib/posBranchSync";

/** "ซิงก์จาก POS" button on the branches page — same pass the cron runs, on demand. */
export async function POST() {
  const staff = await requirePermission("branch.create");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });
  const result = await syncBranchesFromPos();
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
