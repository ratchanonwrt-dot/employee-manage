-- ค่ารถ / เงินได้อื่นๆ on factory pay lines (already in totalPay, now stored so slips show them)
ALTER TABLE "factory_payroll_run_lines" ADD COLUMN "transportPay" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "factory_payroll_run_lines" ADD COLUMN "otherIncomeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;
