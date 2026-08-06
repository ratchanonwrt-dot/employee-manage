-- AlterEnum
ALTER TYPE "FactoryAttendanceStatus" ADD VALUE 'LEAVE';

-- AlterTable
ALTER TABLE "factory_daily_attendance" ADD COLUMN "otAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "daily_shift_overrides" ADD COLUMN "otAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "daily_shift_overrides" ADD COLUMN "isPaidLeave" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "payroll_run_lines" ADD COLUMN "paidLeaveDays" INTEGER NOT NULL DEFAULT 0;
