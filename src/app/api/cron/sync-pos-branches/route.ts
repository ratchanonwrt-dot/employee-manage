import { NextRequest, NextResponse } from "next/server";
import { syncBranchesFromPos } from "@/lib/posBranchSync";

export const dynamic = "force-dynamic";

/** Daily guaranteed pass of the POS → HR branch sync (see vercel.json crons);
 * the pages also run it opportunistically, this just makes sure a new shop
 * never waits more than a day even if nobody opens the app. */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await syncBranchesFromPos();
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
