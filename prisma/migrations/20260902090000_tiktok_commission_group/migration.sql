-- Tags rows from a shared multi-host live session so the UI can show them as
-- one live instead of what would look like two separate ones.
ALTER TABLE "tiktok_commissions" ADD COLUMN "groupId" TEXT;
CREATE INDEX "tiktok_commissions_groupId_idx" ON "tiktok_commissions"("groupId");
