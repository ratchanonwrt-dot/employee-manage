-- Social security moves from a single once-a-month amount (previously always
-- deducted in Period 2 only) to two independent manager-typed amounts, one
-- deducted every time Period 1 is paid and one every time Period 2 is paid.
-- Existing values are preserved into Period 2's column so nothing changes
-- for already-configured employees until HR explicitly fills in Period 1 too.

-- employees
ALTER TABLE "employees" ADD COLUMN "socialSecurityAmountPeriod1" DECIMAL(10,2);
ALTER TABLE "employees" ADD COLUMN "socialSecurityAmountPeriod2" DECIMAL(10,2);
UPDATE "employees" SET "socialSecurityAmountPeriod2" = "socialSecurityAmount" WHERE "socialSecurityAmount" IS NOT NULL;
ALTER TABLE "employees" DROP COLUMN "socialSecurityAmount";

-- factory_employees
ALTER TABLE "factory_employees" ADD COLUMN "socialSecurityAmountPeriod1" DECIMAL(10,2);
ALTER TABLE "factory_employees" ADD COLUMN "socialSecurityAmountPeriod2" DECIMAL(10,2);
UPDATE "factory_employees" SET "socialSecurityAmountPeriod2" = "socialSecurityAmount" WHERE "socialSecurityAmount" IS NOT NULL;
ALTER TABLE "factory_employees" DROP COLUMN "socialSecurityAmount";

-- backoffice_employees (unused feature so far, kept in sync for consistency)
ALTER TABLE "backoffice_employees" ADD COLUMN "socialSecurityAmountPeriod1" DECIMAL(10,2);
ALTER TABLE "backoffice_employees" ADD COLUMN "socialSecurityAmountPeriod2" DECIMAL(10,2);
UPDATE "backoffice_employees" SET "socialSecurityAmountPeriod2" = "socialSecurityAmount" WHERE "socialSecurityAmount" IS NOT NULL;
ALTER TABLE "backoffice_employees" DROP COLUMN "socialSecurityAmount";
