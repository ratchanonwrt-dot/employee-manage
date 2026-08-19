-- AlterTable: bring branch/PT closed-period snapshots in line with the
-- statutory-deduction columns FactoryPayrollRunLine/BackOfficePayrollRunLine already have
ALTER TABLE "payroll_run_lines" ADD COLUMN "socialSecurityDeduction" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "payroll_run_lines" ADD COLUMN "withholdingTax" DECIMAL(10,2) NOT NULL DEFAULT 0;
