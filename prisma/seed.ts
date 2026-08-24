import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { PERMISSIONS } from "../src/lib/permissions";

const prisma = new PrismaClient();

// [code, name, mon..sun required, canRotate, transportPerTrip (one-way baht; null = fill in later)]
const all1 = (n: number) => [n, n, n, n, n, n, n] as const;
const weekend2 = [1, 1, 1, 1, 1, 2, 2] as const; // 1 weekdays, 2 Sat-Sun
type BranchSeed = readonly [string, string, number, number, number, number, number, number, number, boolean, number | null];
const BRANCHES: BranchSeed[] = [
  ["BR01", "บรรทัดทอง (BTT)", ...all1(1), true, null],
  ["BR02", "อโศก (Asoke)", ...all1(1), true, 44],
  ["BR03", "บางซื่อ (Taopoon)", ...all1(1), true, 0],
  ["BR04", "โรงงาน", ...all1(0), false, null],
  ["BR05", "Siam Paragon", 1, 1, 1, 1, 2, 2, 2, true, 72],
  ["BR06", "Iconsiam", ...all1(1), false, null],
  ["BR07", "EmQuartier", ...all1(1), true, 61],
  ["BR08", "Emporium", ...all1(1), true, 61],
  ["BR09", "The Mall Bangkae", ...all1(1), true, 44],
  ["BR10", "The Mall Bangkapi", ...all1(1), true, null],
  ["BR11", "The Mall Thapra", ...all1(1), false, 37],
  ["BR12", "Central Embassy", ...all1(1), true, 67],
  ["BR13", "Central Ladprao", ...all1(3), true, 27],
  ["BR14", "Central Pinklao", ...weekend2, false, null],
  ["BR15", "Central Westgate", ...weekend2, true, null],
  ["BR16", "Central Rama III", ...all1(1), false, null],
  ["BR17", "Central Northville", ...weekend2, true, null],
  ["BR18", "Robinson Ratchapruek", ...weekend2, false, null],
  ["BR19", "One Bangkok", ...all1(3), true, 44],
  ["BR20", "The Mall Ramkamhaeng", ...all1(1), false, null],
  ["BR21", "Design Village Bangna", ...all1(1), false, null],
];

async function main() {
  for (const [code, name, mon, tue, wed, thu, fri, sat, sun, canRotate, transport] of BRANCHES) {
    const data = {
      name,
      monRequired: mon, tueRequired: tue, wedRequired: wed, thuRequired: thu,
      friRequired: fri, satRequired: sat, sunRequired: sun,
      canRotate,
      transportPerTrip: transport,
    };
    // update: {} on purpose — this list is the ORIGINAL roster, not the current
    // truth. Headcounts, transport costs, canRotate and even branch names are
    // edited in the app afterwards, so an `update: data` here would silently
    // revert HR's work every time someone re-runs the seed to pick up new
    // permission keys. Seeding a branch is a one-time create.
    await prisma.branch.upsert({ where: { code }, create: { code, ...data }, update: {} });
  }
  console.log(`Seeded ${BRANCHES.length} branches (existing ones left untouched)`);

  await prisma.factoryTeam.upsert({ where: { name: "Candy Team" }, create: { name: "Candy Team" }, update: {} });
  console.log("Seeded factory team: Candy Team");

  const email = process.env.SEED_SUPERADMIN_EMAIL;
  const password = process.env.SEED_SUPERADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("Set SEED_SUPERADMIN_EMAIL and SEED_SUPERADMIN_PASSWORD in .env before seeding");
  }

  // Case-insensitive lookup: UserAccount.email has no citext/lower-case constraint,
  // so a differently-cased SEED_SUPERADMIN_EMAIL than what's already in the DB
  // would otherwise create a duplicate account every time this script reruns.
  const existing = await prisma.userAccount.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (!existing) {
    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.userAccount.create({
      data: { name: "HR Admin", email, passwordHash, role: "MASTER" },
    });
    console.log(`Seeded Master account: ${email}`);
  }

  const roleDefaults: Record<"MASTER" | "MANAGER" | "SUPERVISOR" | "HR" | "OFFICER", boolean> = {
    MASTER: true,
    MANAGER: true,
    SUPERVISOR: true,
    HR: true,
    OFFICER: false,
  };
  // Per-key overrides for keys where the blanket role default would defeat the
  // point of the key (e.g. payroll separation of duties: the person who
  // confirms a branch's data shouldn't also be the one closing the period).
  // Only applied on first-seed (create); re-running never clobbers a value an
  // admin already changed via the Permission Matrix, same as the blanket path.
  const roleOverrides: Partial<Record<string, Partial<Record<keyof typeof roleDefaults, boolean>>>> = {
    "payroll.branchReview.confirm": { MANAGER: true, SUPERVISOR: true, HR: false },
    "payroll.period.close": { MANAGER: false, SUPERVISOR: false, HR: true },
    "payroll.entryApproval.approve": { MANAGER: true, SUPERVISOR: true, HR: false },
  };
  for (const role of Object.keys(roleDefaults) as (keyof typeof roleDefaults)[]) {
    for (const perm of PERMISSIONS) {
      const allowed = roleOverrides[perm.key]?.[role] ?? roleDefaults[role];
      await prisma.rolePermission.upsert({
        where: { role_key: { role, key: perm.key } },
        create: { role, key: perm.key, allowed },
        update: {},
      });
    }
  }
  console.log(`Seeded/verified ${PERMISSIONS.length} permission keys for ${Object.keys(roleDefaults).length} roles`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
