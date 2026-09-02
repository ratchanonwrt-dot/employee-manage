-- Freeze who shares a utility bill at the moment it's typed, so a later
-- move-in/move-out never re-prices an already-paid month. Existing rows keep
-- an empty array and fall back to the room's current occupants (old behavior).
ALTER TABLE "staff_room_utility_bills" ADD COLUMN "occupantIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "factory_room_utility_bills" ADD COLUMN "occupantIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
