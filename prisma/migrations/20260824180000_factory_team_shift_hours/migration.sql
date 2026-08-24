-- Factory teams work different shifts, including a night shift that runs
-- 17:00 -> 05:00 the next morning. Storing the window per team is what lets the
-- attendance code decide which DAY a 05:00 punch belongs to (the day the shift
-- started) instead of assuming every shift fits inside one calendar date.
--
-- Defaults describe a day shift, so existing teams keep behaving as before
-- until someone sets the real hours on the factory page.

ALTER TABLE "factory_teams" ADD COLUMN "startTime" TEXT NOT NULL DEFAULT '08:00';
ALTER TABLE "factory_teams" ADD COLUMN "endTime" TEXT NOT NULL DEFAULT '17:00';
