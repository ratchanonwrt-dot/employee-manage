-- AlterTable
ALTER TABLE "factory_employees" ADD COLUMN "teamId" TEXT;

-- CreateTable
CREATE TABLE "factory_teams" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "factory_teams_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "factory_teams_name_key" ON "factory_teams"("name");

-- AddForeignKey
ALTER TABLE "factory_employees" ADD CONSTRAINT "factory_employees_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "factory_teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;
