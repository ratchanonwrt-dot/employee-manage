-- Office: add a freelance flag (subject to 3% withholding tax) and the frozen
-- withholding-tax amount on closed office payroll run lines.

ALTER TABLE "office_employees" ADD COLUMN "isFreelance" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "office_payroll_run_lines" ADD COLUMN "withholdingTax" DECIMAL(10,2) NOT NULL DEFAULT 0;
