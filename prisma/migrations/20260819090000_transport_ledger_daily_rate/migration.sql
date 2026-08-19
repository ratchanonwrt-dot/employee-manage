-- AlterEnum: 4 new manual adjustment-ledger types
ALTER TYPE "PayrollAdjustmentType" ADD VALUE 'TRANSPORT_ADVANCE';
ALTER TYPE "PayrollAdjustmentType" ADD VALUE 'TRANSPORT_REPAY';
ALTER TYPE "PayrollAdjustmentType" ADD VALUE 'OTHER_INCOME';
ALTER TYPE "PayrollAdjustmentType" ADD VALUE 'OTHER_DEDUCTION';

-- AlterTable: Daily Rate employees (permanent staff paid per day worked)
ALTER TABLE "employees" ADD COLUMN "isDailyRate" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "employees" ADD COLUMN "dailyRateAmount" DECIMAL(10,2);

-- AlterTable: frozen snapshot gains an "other income" bucket
ALTER TABLE "payroll_run_lines" ADD COLUMN "otherIncomeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- DropForeignKey: remove the automatic ROTATING transport-advance/reconciliation system
-- (replaced by manual TRANSPORT_ADVANCE/TRANSPORT_REPAY ledger entries). Table was empty
-- (0 rows) at removal time, so no data was lost.
ALTER TABLE "transport_advance_payments" DROP CONSTRAINT IF EXISTS "transport_advance_payments_employeeId_fkey";
ALTER TABLE "transport_advance_payments" DROP CONSTRAINT IF EXISTS "transport_advance_payments_recordedByUserId_fkey";

-- DropTable
DROP TABLE IF EXISTS "transport_advance_payments";

-- AlterTable: drop the now-dead advance-month marker
ALTER TABLE "payroll_runs" DROP COLUMN IF EXISTS "transportAdvanceMonth";
