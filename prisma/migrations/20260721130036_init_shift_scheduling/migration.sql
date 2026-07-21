-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('SUPER_ADMIN', 'BRANCH_MANAGER');

-- CreateEnum
CREATE TYPE "EmployeeType" AS ENUM ('ROTATING', 'FIXED', 'PART_TIME');

-- CreateEnum
CREATE TYPE "Weekday" AS ENUM ('MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN');

-- CreateEnum
CREATE TYPE "ShiftStatus" AS ENUM ('WORKING', 'OFF', 'AVAILABLE', 'NOT_SCHEDULED');

-- CreateTable
CREATE TABLE "branches" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "canRotate" BOOLEAN NOT NULL DEFAULT true,
    "transportPerTrip" DECIMAL(10,2),
    "monRequired" INTEGER NOT NULL DEFAULT 1,
    "tueRequired" INTEGER NOT NULL DEFAULT 1,
    "wedRequired" INTEGER NOT NULL DEFAULT 1,
    "thuRequired" INTEGER NOT NULL DEFAULT 1,
    "friRequired" INTEGER NOT NULL DEFAULT 1,
    "satRequired" INTEGER NOT NULL DEFAULT 1,
    "sunRequired" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "passwordHash" TEXT NOT NULL,
    "role" "StaffRole" NOT NULL DEFAULT 'BRANCH_MANAGER',
    "branchId" TEXT,
    "employeeType" "EmployeeType" NOT NULL DEFAULT 'ROTATING',
    "canWorkAlone" BOOLEAN NOT NULL DEFAULT false,
    "hasOwnVehicle" BOOLEAN NOT NULL DEFAULT false,
    "salary" DECIMAL(10,2),
    "transportPerTrip" DECIMAL(10,2),
    "minDaysOffPerMonth" INTEGER NOT NULL DEFAULT 4,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_transfer_logs" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "fromBranchId" TEXT,
    "toBranchId" TEXT,
    "changedByStaffId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_transfer_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weekly_shift_assignments" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "day" "Weekday" NOT NULL,
    "status" "ShiftStatus" NOT NULL DEFAULT 'NOT_SCHEDULED',
    "branchId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "weekly_shift_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_shift_overrides" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "status" "ShiftStatus" NOT NULL,
    "branchId" TEXT,
    "note" TEXT,
    "recordedByStaffId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_shift_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "branches_code_key" ON "branches"("code");

-- CreateIndex
CREATE UNIQUE INDEX "staff_users_email_key" ON "staff_users"("email");

-- CreateIndex
CREATE INDEX "staff_users_branchId_idx" ON "staff_users"("branchId");

-- CreateIndex
CREATE INDEX "staff_transfer_logs_staffId_idx" ON "staff_transfer_logs"("staffId");

-- CreateIndex
CREATE UNIQUE INDEX "weekly_shift_assignments_staffId_day_key" ON "weekly_shift_assignments"("staffId", "day");

-- CreateIndex
CREATE INDEX "daily_shift_overrides_date_idx" ON "daily_shift_overrides"("date");

-- CreateIndex
CREATE UNIQUE INDEX "daily_shift_overrides_staffId_date_key" ON "daily_shift_overrides"("staffId", "date");

-- AddForeignKey
ALTER TABLE "staff_users" ADD CONSTRAINT "staff_users_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_transfer_logs" ADD CONSTRAINT "staff_transfer_logs_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_transfer_logs" ADD CONSTRAINT "staff_transfer_logs_fromBranchId_fkey" FOREIGN KEY ("fromBranchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_transfer_logs" ADD CONSTRAINT "staff_transfer_logs_toBranchId_fkey" FOREIGN KEY ("toBranchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_transfer_logs" ADD CONSTRAINT "staff_transfer_logs_changedByStaffId_fkey" FOREIGN KEY ("changedByStaffId") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_shift_assignments" ADD CONSTRAINT "weekly_shift_assignments_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_shift_assignments" ADD CONSTRAINT "weekly_shift_assignments_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_shift_overrides" ADD CONSTRAINT "daily_shift_overrides_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_shift_overrides" ADD CONSTRAINT "daily_shift_overrides_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_shift_overrides" ADD CONSTRAINT "daily_shift_overrides_recordedByStaffId_fkey" FOREIGN KEY ("recordedByStaffId") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
