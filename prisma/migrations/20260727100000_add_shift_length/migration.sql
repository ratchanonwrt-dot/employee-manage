-- CreateEnum
CREATE TYPE "ShiftLength" AS ENUM ('FULL_DAY', 'HALF_DAY');

-- AlterTable
ALTER TABLE "weekly_shift_assignments" ADD COLUMN "shiftLength" "ShiftLength" NOT NULL DEFAULT 'FULL_DAY';

-- AlterTable
ALTER TABLE "daily_shift_overrides" ADD COLUMN "shiftLength" "ShiftLength" NOT NULL DEFAULT 'FULL_DAY';
