-- Snapshot the employee's display name onto each manual accounting entry — needed
-- for "other" (fully historical, no employee record at all) rows, and safer for
-- real employees too if their record is ever deleted outright. No existing rows.

ALTER TABLE "accounting_monthly_entries" ADD COLUMN "employeeName" TEXT NOT NULL;
