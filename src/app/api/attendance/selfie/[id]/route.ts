import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rolePermissions";
import { readSelfie } from "@/lib/selfieStorage";

/** Serve one check-in photo, to one authorised viewer.
 *
 * The blob store is private, so this is the ONLY way to see a selfie: the image
 * is streamed through here after a permission check, and no URL that works
 * outside the app is ever produced. That is also why the route takes a punch id
 * rather than a blob URL — there is no way to point it at anything that isn't
 * an attendance photo. */

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requirePermission("attendance.view");
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const punch = await prisma.branchCheckIn.findUnique({
    where: { id: params.id },
    select: { selfieUrl: true },
  });
  if (!punch?.selfieUrl) return NextResponse.json({ error: "ไม่พบรูป" }, { status: 404 });

  const file = await readSelfie(punch.selfieUrl);
  if (!file) return NextResponse.json({ error: "อ่านรูปไม่สำเร็จ" }, { status: 502 });

  return new NextResponse(file.body as BodyInit, {
    headers: {
      "Content-Type": file.contentType,
      // A punch photo never changes, so let the reviewer's browser keep it while
      // they scroll a day's table — but privately, never in a shared cache.
      "Cache-Control": "private, max-age=3600",
    },
  });
}
