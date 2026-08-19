-- AlterEnum: Holiday-pay adjustment type (additive, pays immediately, not deferred like OT)
ALTER TYPE "PayrollAdjustmentType" ADD VALUE 'HOLIDAY';

-- AlterEnum: formalize factory + Back Office payroll periods
ALTER TYPE "PayrollPeriodType" ADD VALUE 'FACTORY_PERIOD_1';
ALTER TYPE "PayrollPeriodType" ADD VALUE 'FACTORY_PERIOD_2';
ALTER TYPE "PayrollPeriodType" ADD VALUE 'BACKOFFICE_PERIOD_1';
ALTER TYPE "PayrollPeriodType" ADD VALUE 'BACKOFFICE_PERIOD_2';
ALTER TYPE "PayrollPeriodType" ADD VALUE 'BACKOFFICE_MONTHLY';

-- CreateEnum
CREATE TYPE "BackOfficePayFrequency" AS ENUM ('MONTHLY', 'SEMI_MONTHLY');

-- AlterTable: statutory deductions on branch employees
ALTER TABLE "employees" ADD COLUMN "socialSecurityEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "employees" ADD COLUMN "socialSecurityAmount" DECIMAL(10,2);
ALTER TABLE "employees" ADD COLUMN "withholdingTaxEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable: statutory deductions on factory employees
ALTER TABLE "factory_employees" ADD COLUMN "socialSecurityEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "factory_employees" ADD COLUMN "socialSecurityAmount" DECIMAL(10,2);
ALTER TABLE "factory_employees" ADD COLUMN "withholdingTaxEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "backoffice_employees" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "position" TEXT,
    "salary" DECIMAL(10,2),
    "payFrequency" "BackOfficePayFrequency" NOT NULL DEFAULT 'SEMI_MONTHLY',
    "hireDate" TIMESTAMP(3),
    "resignDate" TIMESTAMP(3),
    "notes" TEXT,
    "bankName" TEXT,
    "bankAccountNumber" TEXT,
    "bankAccountName" TEXT,
    "socialSecurityEnabled" BOOLEAN NOT NULL DEFAULT false,
    "socialSecurityAmount" DECIMAL(10,2),
    "withholdingTaxEnabled" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "backoffice_employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backoffice_employee_change_logs" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "changedByUserId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "changes" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backoffice_employee_change_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backoffice_payroll_adjustments" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "type" "PayrollAdjustmentType" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "note" TEXT,
    "recordedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedByUserId" TEXT,
    "approvedAt" TIMESTAMP(3),

    CONSTRAINT "backoffice_payroll_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "factory_payroll_run_lines" (
    "id" TEXT NOT NULL,
    "payrollRunId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "salary" DECIMAL(10,2) NOT NULL,
    "paidCalendarDays" INTEGER NOT NULL,
    "rangeWorkDays" INTEGER NOT NULL,
    "otHours" DECIMAL(4,1) NOT NULL,
    "otPay" DECIMAL(10,2) NOT NULL,
    "adjustmentDeduction" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "utilityDeduction" DECIMAL(10,2) NOT NULL,
    "socialSecurityDeduction" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "withholdingTax" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "basePay" DECIMAL(10,2) NOT NULL,
    "totalPay" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "factory_payroll_run_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backoffice_payroll_run_lines" (
    "id" TEXT NOT NULL,
    "payrollRunId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "payFrequency" "BackOfficePayFrequency" NOT NULL,
    "salary" DECIMAL(10,2) NOT NULL,
    "paidCalendarDays" INTEGER NOT NULL,
    "otPay" DECIMAL(10,2) NOT NULL,
    "adjustmentDeduction" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "socialSecurityDeduction" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "withholdingTax" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "basePay" DECIMAL(10,2) NOT NULL,
    "totalPay" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "backoffice_payroll_run_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "backoffice_employee_change_logs_employeeId_idx" ON "backoffice_employee_change_logs"("employeeId");

-- CreateIndex
CREATE INDEX "backoffice_payroll_adjustments_employeeId_date_idx" ON "backoffice_payroll_adjustments"("employeeId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "factory_payroll_run_lines_payrollRunId_employeeId_key" ON "factory_payroll_run_lines"("payrollRunId", "employeeId");

-- CreateIndex
CREATE INDEX "factory_payroll_run_lines_employeeId_idx" ON "factory_payroll_run_lines"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "backoffice_payroll_run_lines_payrollRunId_employeeId_key" ON "backoffice_payroll_run_lines"("payrollRunId", "employeeId");

-- CreateIndex
CREATE INDEX "backoffice_payroll_run_lines_employeeId_idx" ON "backoffice_payroll_run_lines"("employeeId");

-- AddForeignKey
ALTER TABLE "backoffice_employee_change_logs" ADD CONSTRAINT "backoffice_employee_change_logs_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "backoffice_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backoffice_employee_change_logs" ADD CONSTRAINT "backoffice_employee_change_logs_changedByUserId_fkey" FOREIGN KEY ("changedByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backoffice_payroll_adjustments" ADD CONSTRAINT "backoffice_payroll_adjustments_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "backoffice_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backoffice_payroll_adjustments" ADD CONSTRAINT "backoffice_payroll_adjustments_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backoffice_payroll_adjustments" ADD CONSTRAINT "backoffice_payroll_adjustments_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_payroll_run_lines" ADD CONSTRAINT "factory_payroll_run_lines_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_payroll_run_lines" ADD CONSTRAINT "factory_payroll_run_lines_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "factory_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backoffice_payroll_run_lines" ADD CONSTRAINT "backoffice_payroll_run_lines_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backoffice_payroll_run_lines" ADD CONSTRAINT "backoffice_payroll_run_lines_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "backoffice_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
