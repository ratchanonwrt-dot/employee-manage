-- A salary / daily-rate edit can now say which pay period it applies from,
-- instead of silently taking effect the moment it was typed.
ALTER TABLE "employee_change_logs" ADD COLUMN "effectiveFrom" DATE;
ALTER TABLE "factory_employee_change_logs" ADD COLUMN "effectiveFrom" DATE;
ALTER TABLE "office_employee_change_logs" ADD COLUMN "effectiveFrom" DATE;
