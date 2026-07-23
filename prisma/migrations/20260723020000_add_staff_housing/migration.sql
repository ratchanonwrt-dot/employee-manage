-- CreateEnum
CREATE TYPE "StaffRoomBuilding" AS ENUM ('TAOPOON', 'NEW_BUILDING');

-- AlterTable
ALTER TABLE "employees" ADD COLUMN "roomId" TEXT;

-- CreateTable
CREATE TABLE "staff_rooms" (
    "id" TEXT NOT NULL,
    "roomNumber" TEXT NOT NULL,
    "building" "StaffRoomBuilding" NOT NULL,
    "capacity" INTEGER,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_room_utility_bills" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "totalBill" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_room_utility_bills_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_rooms_roomNumber_key" ON "staff_rooms"("roomNumber");

-- CreateIndex
CREATE UNIQUE INDEX "staff_room_utility_bills_roomId_month_key" ON "staff_room_utility_bills"("roomId", "month");

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "staff_rooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_room_utility_bills" ADD CONSTRAINT "staff_room_utility_bills_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "staff_rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
