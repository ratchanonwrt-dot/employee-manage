-- Wage base of automatic social security (Oct 2026+), frozen per closed pay line
ALTER TABLE "payroll_run_lines" ADD COLUMN "socialSecurityWage" DECIMAL(10,2);
ALTER TABLE "factory_payroll_run_lines" ADD COLUMN "socialSecurityWage" DECIMAL(10,2);
ALTER TABLE "office_payroll_run_lines" ADD COLUMN "socialSecurityWage" DECIMAL(10,2);
