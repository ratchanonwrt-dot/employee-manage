-- DropForeignKey
ALTER TABLE "daily_shift_overrides" DROP CONSTRAINT "daily_shift_overrides_recordedByStaffId_fkey";

-- DropForeignKey
ALTER TABLE "daily_shift_overrides" DROP CONSTRAINT "daily_shift_overrides_staffId_fkey";

-- DropForeignKey
ALTER TABLE "pt_allowed_branches" DROP CONSTRAINT "pt_allowed_branches_branchId_fkey";

-- DropForeignKey
ALTER TABLE "pt_allowed_branches" DROP CONSTRAINT "pt_allowed_branches_staffId_fkey";

-- DropForeignKey
ALTER TABLE "staff_transfer_logs" DROP CONSTRAINT "staff_transfer_logs_changedByStaffId_fkey";

-- DropForeignKey
ALTER TABLE "staff_transfer_logs" DROP CONSTRAINT "staff_transfer_logs_staffId_fkey";

-- DropForeignKey
ALTER TABLE "staff_users" DROP CONSTRAINT "staff_users_branchId_fkey";

-- DropForeignKey
ALTER TABLE "weekly_shift_assignments" DROP CONSTRAINT "weekly_shift_assignments_staffId_fkey";

-- DropIndex
DROP INDEX "daily_shift_overrides_staffId_date_key";

-- DropIndex
DROP INDEX "staff_transfer_logs_staffId_idx";

-- DropIndex
DROP INDEX "weekly_shift_assignments_staffId_day_key";

-- AlterTable
ALTER TABLE "daily_shift_overrides" DROP COLUMN "recordedByStaffId",
DROP COLUMN "staffId",
ADD COLUMN     "employeeId" TEXT NOT NULL,
ADD COLUMN     "recordedByUserId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "staff_transfer_logs" DROP COLUMN "changedByStaffId",
DROP COLUMN "staffId",
ADD COLUMN     "changedByUserId" TEXT NOT NULL,
ADD COLUMN     "employeeId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "weekly_shift_assignments" DROP COLUMN "staffId",
ADD COLUMN     "employeeId" TEXT NOT NULL;

-- DropTable
DROP TABLE "pt_allowed_branches";

-- DropTable
DROP TABLE "staff_users";

-- CreateTable
CREATE TABLE "user_accounts" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "StaffRole" NOT NULL DEFAULT 'BRANCH_MANAGER',
    "branchId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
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

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_allowed_branches" (
    "employeeId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,

    CONSTRAINT "employee_allowed_branches_pkey" PRIMARY KEY ("employeeId","branchId")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_accounts_email_key" ON "user_accounts"("email");

-- CreateIndex
CREATE INDEX "user_accounts_branchId_idx" ON "user_accounts"("branchId");

-- CreateIndex
CREATE INDEX "employees_branchId_idx" ON "employees"("branchId");

-- CreateIndex
CREATE UNIQUE INDEX "daily_shift_overrides_employeeId_date_key" ON "daily_shift_overrides"("employeeId", "date");

-- CreateIndex
CREATE INDEX "staff_transfer_logs_employeeId_idx" ON "staff_transfer_logs"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "weekly_shift_assignments_employeeId_day_key" ON "weekly_shift_assignments"("employeeId", "day");

-- AddForeignKey
ALTER TABLE "user_accounts" ADD CONSTRAINT "user_accounts_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_allowed_branches" ADD CONSTRAINT "employee_allowed_branches_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_allowed_branches" ADD CONSTRAINT "employee_allowed_branches_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_transfer_logs" ADD CONSTRAINT "staff_transfer_logs_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_transfer_logs" ADD CONSTRAINT "staff_transfer_logs_changedByUserId_fkey" FOREIGN KEY ("changedByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_shift_assignments" ADD CONSTRAINT "weekly_shift_assignments_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_shift_overrides" ADD CONSTRAINT "daily_shift_overrides_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_shift_overrides" ADD CONSTRAINT "daily_shift_overrides_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

