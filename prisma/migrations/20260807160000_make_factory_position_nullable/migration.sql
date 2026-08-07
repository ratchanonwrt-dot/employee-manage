-- AlterTable: position is now only meaningful for Crepe Team members —
-- Candy/Office Team members don't need a duty breakdown.
ALTER TABLE "factory_employees" ALTER COLUMN "position" DROP NOT NULL;
