-- CreateEnum
CREATE TYPE "PayrollPeriodType" AS ENUM ('BRANCH_PERIOD_1', 'BRANCH_PERIOD_2', 'PART_TIME_WEEKLY');

-- AlterTable
ALTER TABLE "employees" ADD COLUMN "bankName" TEXT;
ALTER TABLE "employees" ADD COLUMN "bankAccountNumber" TEXT;
ALTER TABLE "employees" ADD COLUMN "bankAccountName" TEXT;

-- CreateTable
CREATE TABLE "payroll_runs" (
    "id" TEXT NOT NULL,
    "periodType" "PayrollPeriodType" NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "payDate" DATE NOT NULL,
    "transportAdvanceMonth" TEXT,
    "otRate" DECIMAL(10,2) NOT NULL,
    "note" TEXT,
    "closedByUserId" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_run_lines" (
    "id" TEXT NOT NULL,
    "payrollRunId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "employeeType" "EmployeeType" NOT NULL,
    "salary" DECIMAL(10,2) NOT NULL,
    "monthlyWorkDays" INTEGER NOT NULL,
    "rangeWorkDays" INTEGER NOT NULL,
    "rangeOffDays" INTEGER NOT NULL,
    "otDays" INTEGER NOT NULL,
    "halfDays" INTEGER NOT NULL,
    "basePay" DECIMAL(10,2) NOT NULL,
    "otPay" DECIMAL(10,2) NOT NULL,
    "transportTotal" DECIMAL(10,2) NOT NULL,
    "utilityDeduction" DECIMAL(10,2) NOT NULL,
    "totalPay" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "payroll_run_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branch_period_confirmations" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "periodType" "PayrollPeriodType" NOT NULL,
    "periodStart" DATE NOT NULL,
    "confirmedByUserId" TEXT NOT NULL,
    "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,

    CONSTRAINT "branch_period_confirmations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payroll_runs_periodType_periodStart_key" ON "payroll_runs"("periodType", "periodStart");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_run_lines_payrollRunId_employeeId_key" ON "payroll_run_lines"("payrollRunId", "employeeId");

-- CreateIndex
CREATE INDEX "payroll_run_lines_employeeId_idx" ON "payroll_run_lines"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "branch_period_confirmations_branchId_periodType_periodStart_key" ON "branch_period_confirmations"("branchId", "periodType", "periodStart");

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_closedByUserId_fkey" FOREIGN KEY ("closedByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "payroll_run_lines_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "payroll_run_lines_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_period_confirmations" ADD CONSTRAINT "branch_period_confirmations_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_period_confirmations" ADD CONSTRAINT "branch_period_confirmations_confirmedByUserId_fkey" FOREIGN KEY ("confirmedByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
