-- Check-in devices now pair with a phone number the person types themselves,
-- instead of a number HR pre-filled on the branch. That makes the OTP prove
-- only "I can answer this phone", so pairing no longer implies authorisation —
-- an HR approval step carries that meaning instead.
--
-- Additive and safe on a live table: both columns are nullable, and a NULL
-- approvedAt is exactly the "waiting for HR" state the app now checks for.

ALTER TABLE "branch_checkin_devices" ADD COLUMN "pairedPhone" TEXT;
ALTER TABLE "branch_checkin_devices" ADD COLUMN "approvedAt" TIMESTAMP(3);
ALTER TABLE "branch_checkin_devices" ADD COLUMN "approvedByUserId" TEXT;

ALTER TABLE "branch_checkin_devices" ADD CONSTRAINT "branch_checkin_devices_approvedByUserId_fkey"
    FOREIGN KEY ("approvedByUserId") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
