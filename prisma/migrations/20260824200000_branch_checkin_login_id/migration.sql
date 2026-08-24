-- Shops pair a check-in device with the account they already sign into IMS and
-- the CRM with, one per branch, instead of a code that exists only in this app.
-- Nullable: a branch without one still pairs using its POS/CRM branch code.

ALTER TABLE "branches" ADD COLUMN "checkInLoginId" TEXT;
CREATE UNIQUE INDEX "branches_checkInLoginId_key" ON "branches"("checkInLoginId");
