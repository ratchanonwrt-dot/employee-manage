-- paidCalendarDays becomes standard-days (out of a flat 30-day month), which
-- can be fractional for mid-period hires/resignations now that a full
-- half-period is normalized to exactly 15 regardless of calendar length.
ALTER TABLE "factory_payroll_run_lines" ALTER COLUMN "paidCalendarDays" TYPE DECIMAL(5,2);
ALTER TABLE "office_payroll_run_lines" ALTER COLUMN "paidCalendarDays" TYPE DECIMAL(5,2);
