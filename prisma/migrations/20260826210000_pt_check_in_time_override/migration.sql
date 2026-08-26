-- PT staff sometimes start their shift at a different time than full-time
-- staff at the same branch. Both are nullable "HH:MM" overrides on top of the
-- existing openTime/halfDayStartTime — null means "no override, behave as
-- before".
ALTER TABLE "branches" ADD COLUMN "ptOpenTime" TEXT;
ALTER TABLE "employees" ADD COLUMN "checkInStartTimeOverride" TEXT;
