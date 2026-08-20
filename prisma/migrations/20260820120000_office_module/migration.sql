-- Rename the unused Back Office model set to Office and trim it down to
-- OFFICE's rules (no pay-frequency choice, no statutory deductions, no
-- holiday pay). Confirmed via a read-only query before writing this file:
-- zero rows exist in any backoffice_* table, and zero rows anywhere use
-- BACKOFFICE_PERIOD_1/2 or BACKOFFICE_MONTHLY — this is a pure rename+trim,
-- not a data migration.

-- 1. Drop fields OFFICE doesn't need.
ALTER TABLE "backoffice_employees" DROP COLUMN "payFrequency";
ALTER TABLE "backoffice_employees" DROP COLUMN "socialSecurityEnabled";
ALTER TABLE "backoffice_employees" DROP COLUMN "socialSecurityAmountPeriod1";
ALTER TABLE "backoffice_employees" DROP COLUMN "socialSecurityAmountPeriod2";
ALTER TABLE "backoffice_employees" DROP COLUMN "withholdingTaxEnabled";
ALTER TABLE "backoffice_payroll_run_lines" DROP COLUMN "payFrequency";
ALTER TABLE "backoffice_payroll_run_lines" DROP COLUMN "holidayPay";
ALTER TABLE "backoffice_payroll_run_lines" DROP COLUMN "adjustmentDeduction";
ALTER TABLE "backoffice_payroll_run_lines" DROP COLUMN "socialSecurityDeduction";
ALTER TABLE "backoffice_payroll_run_lines" DROP COLUMN "withholdingTax";
ALTER TABLE "backoffice_payroll_run_lines" ADD COLUMN "leaveCount" INTEGER NOT NULL DEFAULT 0;
DROP TYPE "BackOfficePayFrequency";

-- 2. Rename tables.
ALTER TABLE "backoffice_employees" RENAME TO "office_employees";
ALTER TABLE "backoffice_employee_change_logs" RENAME TO "office_employee_change_logs";
ALTER TABLE "backoffice_payroll_adjustments" RENAME TO "office_payroll_adjustments";
ALTER TABLE "backoffice_payroll_run_lines" RENAME TO "office_payroll_run_lines";

-- 3. Rename constraints/indexes (Postgres does not auto-rename these on
--    ALTER TABLE ... RENAME TO).
ALTER TABLE "office_employees" RENAME CONSTRAINT "backoffice_employees_pkey" TO "office_employees_pkey";
ALTER TABLE "office_employee_change_logs" RENAME CONSTRAINT "backoffice_employee_change_logs_pkey" TO "office_employee_change_logs_pkey";
ALTER TABLE "office_payroll_adjustments" RENAME CONSTRAINT "backoffice_payroll_adjustments_pkey" TO "office_payroll_adjustments_pkey";
ALTER TABLE "office_payroll_run_lines" RENAME CONSTRAINT "backoffice_payroll_run_lines_pkey" TO "office_payroll_run_lines_pkey";

ALTER INDEX "backoffice_employee_change_logs_employeeId_idx" RENAME TO "office_employee_change_logs_employeeId_idx";
ALTER INDEX "backoffice_payroll_adjustments_employeeId_date_idx" RENAME TO "office_payroll_adjustments_employeeId_date_idx";
ALTER INDEX "backoffice_payroll_run_lines_payrollRunId_employeeId_key" RENAME TO "office_payroll_run_lines_payrollRunId_employeeId_key";
ALTER INDEX "backoffice_payroll_run_lines_employeeId_idx" RENAME TO "office_payroll_run_lines_employeeId_idx";

ALTER TABLE "office_employee_change_logs" RENAME CONSTRAINT "backoffice_employee_change_logs_employeeId_fkey" TO "office_employee_change_logs_employeeId_fkey";
ALTER TABLE "office_employee_change_logs" RENAME CONSTRAINT "backoffice_employee_change_logs_changedByUserId_fkey" TO "office_employee_change_logs_changedByUserId_fkey";
ALTER TABLE "office_payroll_adjustments" RENAME CONSTRAINT "backoffice_payroll_adjustments_employeeId_fkey" TO "office_payroll_adjustments_employeeId_fkey";
ALTER TABLE "office_payroll_adjustments" RENAME CONSTRAINT "backoffice_payroll_adjustments_recordedByUserId_fkey" TO "office_payroll_adjustments_recordedByUserId_fkey";
ALTER TABLE "office_payroll_adjustments" RENAME CONSTRAINT "backoffice_payroll_adjustments_approvedByUserId_fkey" TO "office_payroll_adjustments_approvedByUserId_fkey";
ALTER TABLE "office_payroll_run_lines" RENAME CONSTRAINT "backoffice_payroll_run_lines_payrollRunId_fkey" TO "office_payroll_run_lines_payrollRunId_fkey";
ALTER TABLE "office_payroll_run_lines" RENAME CONSTRAINT "backoffice_payroll_run_lines_employeeId_fkey" TO "office_payroll_run_lines_employeeId_fkey";

-- 4. Rebuild PayrollPeriodType (Postgres cannot drop enum values in place).
ALTER TYPE "PayrollPeriodType" RENAME TO "PayrollPeriodType_old";
CREATE TYPE "PayrollPeriodType" AS ENUM (
  'BRANCH_PERIOD_1', 'BRANCH_PERIOD_2', 'PART_TIME_WEEKLY',
  'FACTORY_PERIOD_1', 'FACTORY_PERIOD_2', 'OFFICE_MONTHLY'
);
ALTER TABLE "payroll_runs" ALTER COLUMN "periodType" TYPE "PayrollPeriodType" USING ("periodType"::text::"PayrollPeriodType");
ALTER TABLE "branch_period_confirmations" ALTER COLUMN "periodType" TYPE "PayrollPeriodType" USING ("periodType"::text::"PayrollPeriodType");
DROP TYPE "PayrollPeriodType_old";

-- 5. Clean up orphaned permission rows from the old backoffice.* keys.
DELETE FROM "role_permissions" WHERE "key" LIKE 'backoffice.%' OR "key" = 'report.backOfficePayroll.view';
