-- AlterTable: single permanent top-level admin flag, never settable via the
-- app itself — only ever set directly in the database.
ALTER TABLE "user_accounts" ADD COLUMN "isSuperAdmin" BOOLEAN NOT NULL DEFAULT false;

-- AlterEnum: the legacy SUPER_ADMIN/BRANCH_MANAGER values are no longer
-- referenced by any row (migrated to HR earlier) and are now removed from
-- the enum type entirely.
BEGIN;
CREATE TYPE "StaffRole_new" AS ENUM ('MANAGER', 'HR', 'OFFICER');
ALTER TABLE "user_accounts" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "user_accounts" ALTER COLUMN "role" TYPE "StaffRole_new" USING ("role"::text::"StaffRole_new");
ALTER TABLE "role_permissions" ALTER COLUMN "role" TYPE "StaffRole_new" USING ("role"::text::"StaffRole_new");
ALTER TYPE "StaffRole" RENAME TO "StaffRole_old";
ALTER TYPE "StaffRole_new" RENAME TO "StaffRole";
DROP TYPE "StaffRole_old";
ALTER TABLE "user_accounts" ALTER COLUMN "role" SET DEFAULT 'OFFICER';
COMMIT;
