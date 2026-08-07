-- AlterTable: drop the schedule-embedded OT/leave fields — replaced by the
-- standalone adjustment ledger below.
ALTER TABLE "daily_shift_overrides" DROP COLUMN "otAmount";
ALTER TABLE "daily_shift_overrides" DROP COLUMN "isPaidLeave";

ALTER TABLE "factory_daily_attendance" DROP COLUMN "otAmount";

-- AlterTable
ALTER TABLE "payroll_run_lines" RENAME COLUMN "paidLeaveDays" TO "leaveDays";
ALTER TABLE "payroll_run_lines" ALTER COLUMN "otDays" SET DEFAULT 0;
ALTER TABLE "payroll_run_lines" ADD COLUMN "adjustmentDeduction" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- CreateEnum
CREATE TYPE "PayrollAdjustmentType" AS ENUM ('OT', 'ABSENCE', 'LEAVE', 'LATE');

-- CreateTable
CREATE TABLE "branch_payroll_adjustments" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "type" "PayrollAdjustmentType" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "note" TEXT,
    "recordedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branch_payroll_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "factory_payroll_adjustments" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "type" "PayrollAdjustmentType" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "note" TEXT,
    "recordedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "factory_payroll_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "branch_payroll_adjustments_employeeId_date_idx" ON "branch_payroll_adjustments"("employeeId", "date");

-- CreateIndex
CREATE INDEX "factory_payroll_adjustments_employeeId_date_idx" ON "factory_payroll_adjustments"("employeeId", "date");

-- AddForeignKey
ALTER TABLE "branch_payroll_adjustments" ADD CONSTRAINT "branch_payroll_adjustments_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_payroll_adjustments" ADD CONSTRAINT "branch_payroll_adjustments_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_payroll_adjustments" ADD CONSTRAINT "factory_payroll_adjustments_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "factory_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_payroll_adjustments" ADD CONSTRAINT "factory_payroll_adjustments_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
