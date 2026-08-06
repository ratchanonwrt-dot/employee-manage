-- AlterTable
ALTER TABLE "staff_rooms" ADD COLUMN "headOccupantId" TEXT;

-- AlterTable
ALTER TABLE "factory_rooms" ADD COLUMN "headOccupantId" TEXT;

-- AddForeignKey
ALTER TABLE "staff_rooms" ADD CONSTRAINT "staff_rooms_headOccupantId_fkey" FOREIGN KEY ("headOccupantId") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_rooms" ADD CONSTRAINT "factory_rooms_headOccupantId_fkey" FOREIGN KEY ("headOccupantId") REFERENCES "factory_employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
