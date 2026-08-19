-- AlterTable: HOLIDAY adjustment pay, frozen into closed-period snapshots
ALTER TABLE "payroll_run_lines" ADD COLUMN "holidayDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "payroll_run_lines" ADD COLUMN "holidayPay" DECIMAL(10,2) NOT NULL DEFAULT 0;

ALTER TABLE "factory_payroll_run_lines" ADD COLUMN "holidayPay" DECIMAL(10,2) NOT NULL DEFAULT 0;

ALTER TABLE "backoffice_payroll_run_lines" ADD COLUMN "holidayPay" DECIMAL(10,2) NOT NULL DEFAULT 0;
