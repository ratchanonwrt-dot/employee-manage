ALTER TABLE "branches" ADD COLUMN "posCode" TEXT;
ALTER TABLE "branches" ADD COLUMN "posSyncedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "branches_posCode_key" ON "branches"("posCode");
