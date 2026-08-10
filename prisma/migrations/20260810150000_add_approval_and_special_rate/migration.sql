-- AlterTable: manager approval sign-off + one-off special-rate PT pay override
ALTER TABLE "daily_shift_overrides" ADD COLUMN "specialRateAmount" DECIMAL(10,2);
ALTER TABLE "daily_shift_overrides" ADD COLUMN "specialRateHours" DECIMAL(4,1);
ALTER TABLE "daily_shift_overrides" ADD COLUMN "approvedByUserId" TEXT;
ALTER TABLE "daily_shift_overrides" ADD COLUMN "approvedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "branch_payroll_adjustments" ADD COLUMN "approvedByUserId" TEXT;
ALTER TABLE "branch_payroll_adjustments" ADD COLUMN "approvedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "factory_payroll_adjustments" ADD COLUMN "approvedByUserId" TEXT;
ALTER TABLE "factory_payroll_adjustments" ADD COLUMN "approvedAt" TIMESTAMP(3);

-- AddForeignKey
ALTER TABLE "daily_shift_overrides" ADD CONSTRAINT "daily_shift_overrides_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_payroll_adjustments" ADD CONSTRAINT "branch_payroll_adjustments_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_payroll_adjustments" ADD CONSTRAINT "factory_payroll_adjustments_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
