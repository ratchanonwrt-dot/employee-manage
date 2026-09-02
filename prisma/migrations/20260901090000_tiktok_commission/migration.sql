-- TikTok live-selling commission ledger (report-only; not part of payroll runs).
CREATE TABLE "tiktok_commissions" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "salesAmount" DECIMAL(12,2) NOT NULL,
    "commissionAmount" DECIMAL(10,2) NOT NULL,
    "note" TEXT,
    "recordedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedByUserId" TEXT,
    "approvedAt" TIMESTAMP(3),

    CONSTRAINT "tiktok_commissions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "tiktok_commissions_employeeId_date_idx" ON "tiktok_commissions"("employeeId", "date");
CREATE INDEX "tiktok_commissions_date_idx" ON "tiktok_commissions"("date");

ALTER TABLE "tiktok_commissions" ADD CONSTRAINT "tiktok_commissions_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "office_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tiktok_commissions" ADD CONSTRAINT "tiktok_commissions_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tiktok_commissions" ADD CONSTRAINT "tiktok_commissions_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
