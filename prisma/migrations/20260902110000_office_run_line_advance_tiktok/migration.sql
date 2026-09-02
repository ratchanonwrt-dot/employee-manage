-- advanceAmount was already deducted from totalPay when closing OFFICE_MONTHLY
-- runs but never stored on its own column (the closed-run API hardcoded 0);
-- tiktokCommission is new — approved TikTok commission now folds into pay.
ALTER TABLE "office_payroll_run_lines" ADD COLUMN "advanceAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "office_payroll_run_lines" ADD COLUMN "tiktokCommission" DECIMAL(10,2) NOT NULL DEFAULT 0;
