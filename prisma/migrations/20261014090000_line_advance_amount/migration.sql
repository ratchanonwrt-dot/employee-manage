-- เบิกเงินล่วงหน้า frozen per branch/factory pay line (office lines already have it)
ALTER TABLE "payroll_run_lines" ADD COLUMN "advanceAmount" DECIMAL(10,2);
ALTER TABLE "factory_payroll_run_lines" ADD COLUMN "advanceAmount" DECIMAL(10,2);
