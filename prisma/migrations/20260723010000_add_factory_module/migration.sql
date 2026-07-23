-- CreateEnum
CREATE TYPE "FactoryPosition" AS ENUM ('PACKING', 'MACHINE', 'STOCK', 'RECIPE', 'OFFICER');

-- CreateEnum
CREATE TYPE "RoomLocation" AS ENUM ('INSIDE_FACTORY', 'OUTSIDE_FACTORY');

-- CreateEnum
CREATE TYPE "FactoryAttendanceStatus" AS ENUM ('WORKING', 'OFF');

-- CreateTable
CREATE TABLE "factory_rooms" (
    "id" TEXT NOT NULL,
    "roomNumber" TEXT NOT NULL,
    "location" "RoomLocation" NOT NULL,
    "capacity" INTEGER,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "factory_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "factory_employees" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "position" "FactoryPosition" NOT NULL,
    "salary" DECIMAL(10,2),
    "otHourlyRate" DECIMAL(10,2),
    "roomId" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "factory_employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "factory_employee_change_logs" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "changedByUserId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "changes" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "factory_employee_change_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "factory_daily_attendance" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "status" "FactoryAttendanceStatus" NOT NULL,
    "otHours" DECIMAL(4,1) NOT NULL DEFAULT 0,
    "note" TEXT,
    "recordedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "factory_daily_attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "factory_room_utility_bills" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "totalBill" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "factory_room_utility_bills_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "factory_rooms_roomNumber_key" ON "factory_rooms"("roomNumber");

-- CreateIndex
CREATE INDEX "factory_employees_roomId_idx" ON "factory_employees"("roomId");

-- CreateIndex
CREATE INDEX "factory_employee_change_logs_employeeId_idx" ON "factory_employee_change_logs"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "factory_daily_attendance_employeeId_date_key" ON "factory_daily_attendance"("employeeId", "date");

-- CreateIndex
CREATE INDEX "factory_daily_attendance_date_idx" ON "factory_daily_attendance"("date");

-- CreateIndex
CREATE UNIQUE INDEX "factory_room_utility_bills_roomId_month_key" ON "factory_room_utility_bills"("roomId", "month");

-- AddForeignKey
ALTER TABLE "factory_employees" ADD CONSTRAINT "factory_employees_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "factory_rooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_employee_change_logs" ADD CONSTRAINT "factory_employee_change_logs_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "factory_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_employee_change_logs" ADD CONSTRAINT "factory_employee_change_logs_changedByUserId_fkey" FOREIGN KEY ("changedByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_daily_attendance" ADD CONSTRAINT "factory_daily_attendance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "factory_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_daily_attendance" ADD CONSTRAINT "factory_daily_attendance_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_room_utility_bills" ADD CONSTRAINT "factory_room_utility_bills_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "factory_rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
