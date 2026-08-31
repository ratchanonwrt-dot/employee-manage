-- Flat monthly allowance (transport/travel etc.) for Office employees.
ALTER TABLE "office_employees" ADD COLUMN "otherIncomeAmount" DECIMAL(10,2);
ALTER TABLE "office_payroll_run_lines" ADD COLUMN "otherIncomeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;
