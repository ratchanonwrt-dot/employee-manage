import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const branchCount = await prisma.branch.count();
  if (branchCount === 0) {
    await prisma.branch.createMany({
      data: Array.from({ length: 20 }, (_, i) => {
        const n = String(i + 1).padStart(2, "0");
        return { code: `BR${n}`, name: `สาขา ${n}` };
      }),
    });
    console.log("Seeded 20 branches (BR01–BR20)");
  }

  const email = process.env.SEED_SUPERADMIN_EMAIL;
  const password = process.env.SEED_SUPERADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("Set SEED_SUPERADMIN_EMAIL and SEED_SUPERADMIN_PASSWORD in .env before seeding");
  }

  const existing = await prisma.staffUser.findUnique({ where: { email } });
  if (!existing) {
    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.staffUser.create({
      data: { name: "HR Admin", email, passwordHash, role: "SUPER_ADMIN" },
    });
    console.log(`Seeded SUPER_ADMIN account: ${email}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
