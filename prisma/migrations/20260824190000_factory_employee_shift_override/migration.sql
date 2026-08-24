-- Shift hours are set per team, but within a team individuals are asked to
-- start earlier or later. Without a per-person override those people would be
-- reported late every single day, which is the fastest way to make an
-- attendance report get ignored.
--
-- Null means "follow the team", so nothing changes for anyone until HR sets an
-- override.

ALTER TABLE "factory_employees" ADD COLUMN "shiftStartTime" TEXT;
ALTER TABLE "factory_employees" ADD COLUMN "shiftEndTime" TEXT;
