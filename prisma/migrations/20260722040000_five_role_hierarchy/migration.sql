-- AlterEnum: expand from 3 roles to the 5-tier hierarchy
ALTER TYPE "StaffRole" ADD VALUE IF NOT EXISTS 'MASTER';
ALTER TYPE "StaffRole" ADD VALUE IF NOT EXISTS 'SUPERVISOR';

-- DataMigration: the sole super-admin account becomes the sole Master
UPDATE "user_accounts" SET "role" = 'MASTER' WHERE "email" = 'admin@lamunn.co.th';

-- AlterTable: the isSuperAdmin flag is retired — the meta-capabilities
-- (managing UserAccounts, editing the Permission Matrix) are now gated
-- directly on role = MASTER instead of a separate flag.
ALTER TABLE "user_accounts" DROP COLUMN IF EXISTS "isSuperAdmin";
