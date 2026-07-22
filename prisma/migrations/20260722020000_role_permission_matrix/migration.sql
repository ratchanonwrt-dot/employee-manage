-- AlterEnum: add the new 3-tier roles (old SUPER_ADMIN/BRANCH_MANAGER values are
-- left in place on the DB type, unused, rather than recreating the enum type)
ALTER TYPE "StaffRole" ADD VALUE IF NOT EXISTS 'MANAGER';
ALTER TYPE "StaffRole" ADD VALUE IF NOT EXISTS 'HR';
ALTER TYPE "StaffRole" ADD VALUE IF NOT EXISTS 'OFFICER';

-- DataMigration: existing SUPER_ADMIN accounts become HR (no BRANCH_MANAGER accounts existed)
UPDATE "user_accounts" SET "role" = 'HR' WHERE "role" = 'SUPER_ADMIN';

-- AlterTable: branch-scoping is no longer meaningful — every role sees every branch now
ALTER TABLE "user_accounts" DROP COLUMN IF EXISTS "branchId";

-- CreateTable
CREATE TABLE "role_permissions" (
    "id" TEXT NOT NULL,
    "role" "StaffRole" NOT NULL,
    "key" TEXT NOT NULL,
    "allowed" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "role_permissions_role_key_key" ON "role_permissions"("role", "key");
