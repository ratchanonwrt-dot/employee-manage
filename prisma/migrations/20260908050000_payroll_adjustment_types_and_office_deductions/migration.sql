-- New adjustment ledger types: ค่าเงินรางวัล, เงินจ่ายคืน, โบนัส (additive),
-- เบิกล่วงหน้าที่ไม่ใช่เงินเดือน, กองทุนสงเคราะห์ลูกจ้าง 0.25% (deductive).
ALTER TYPE "PayrollAdjustmentType" ADD VALUE 'REWARD';
ALTER TYPE "PayrollAdjustmentType" ADD VALUE 'BACK_PAY';
ALTER TYPE "PayrollAdjustmentType" ADD VALUE 'BONUS';
ALTER TYPE "PayrollAdjustmentType" ADD VALUE 'OTHER_ADVANCE';
ALTER TYPE "PayrollAdjustmentType" ADD VALUE 'WELFARE_FUND';

-- Office now supports the full adjustment ledger (not just OT/LEAVE) — give
-- its frozen run line the same holiday/transport/deduction columns
-- branch/factory already have.
ALTER TABLE "office_payroll_run_lines" ADD COLUMN "holidayPay" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "office_payroll_run_lines" ADD COLUMN "transportPay" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "office_payroll_run_lines" ADD COLUMN "adjustmentDeduction" DECIMAL(10,2) NOT NULL DEFAULT 0;
