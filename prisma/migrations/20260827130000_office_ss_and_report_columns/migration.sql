-- Office social security (mirrors branch/factory, but a single flat monthly
-- amount instead of a Period 1/Period 2 split, since OFFICE pays once a month).
ALTER TABLE "office_employees" ADD COLUMN "socialSecurityEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "office_employees" ADD COLUMN "socialSecurityAmount" DECIMAL(10,2);
ALTER TABLE "office_payroll_run_lines" ADD COLUMN "socialSecurityDeduction" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- ภงด.1/ประกันสังคม report: the actual WHT-remitted and SS-contribution figures
-- were already frozen on every payroll run line, just never surfaced here.
ALTER TABLE "accounting_monthly_entries" ADD COLUMN "withholdingTaxAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "accounting_monthly_entries" ADD COLUMN "socialSecurityContribution" DECIMAL(10,2) NOT NULL DEFAULT 0;
