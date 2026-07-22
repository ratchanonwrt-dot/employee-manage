import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/requireStaff";

const requirement = z.number().int().min(0).max(99);

const schema = z.object({
  name: z.string().min(1).optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  isActive: z.boolean().optional(),
  canRotate: z.boolean().optional(),
  transportPerTrip: z.number().min(0).nullable().optional(),
  monRequired: requirement.optional(),
  tueRequired: requirement.optional(),
  wedRequired: requirement.optional(),
  thuRequired: requirement.optional(),
  friRequired: requirement.optional(),
  satRequired: requirement.optional(),
  sunRequired: requirement.optional(),
});

// Fields a BRANCH_MANAGER may touch, for any branch — just the staffing side
// (headcount + rotation eligibility), not identity/contact/status/cost fields.
const MANAGER_EDITABLE_FIELDS = [
  "canRotate",
  "monRequired",
  "tueRequired",
  "wedRequired",
  "thuRequired",
  "friRequired",
  "satRequired",
  "sunRequired",
] as const;

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const staff = await requireStaff(["SUPER_ADMIN", "BRANCH_MANAGER"]);
  if (!staff) return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });

  let data: Record<string, unknown> = parsed.data;
  if (staff.role === "BRANCH_MANAGER") {
    data = Object.fromEntries(
      Object.entries(parsed.data).filter(([key]) => (MANAGER_EDITABLE_FIELDS as readonly string[]).includes(key))
    );
  }

  const branch = await prisma.branch.update({ where: { id: params.id }, data });
  return NextResponse.json({ ok: true, branch });
}
