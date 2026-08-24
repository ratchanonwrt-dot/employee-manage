-- Attendance / check-in module. Branch staff punch on a shared tablet at the
-- shop (live selfie, OTP-paired device); factory staff punch on a fingerprint
-- terminal whose bridge pushes rows into factory_punches.
--
-- Purely additive: every new column is either NOT NULL WITH a default or
-- nullable, so existing branches/employees need no backfill and nothing
-- currently running changes behaviour until the new pages are used.

-- 1. Enums.
CREATE TYPE "PunchDirection" AS ENUM ('IN', 'OUT');
CREATE TYPE "CheckInSource" AS ENUM ('BRANCH_SELFIE', 'FINGERPRINT', 'MANUAL');

-- 2. Per-branch shift window, used to decide "สาย" (mall hours differ per branch).
ALTER TABLE "branches" ADD COLUMN "openTime" TEXT NOT NULL DEFAULT '10:00';
ALTER TABLE "branches" ADD COLUMN "closeTime" TEXT NOT NULL DEFAULT '22:00';
ALTER TABLE "branches" ADD COLUMN "halfDayStartTime" TEXT NOT NULL DEFAULT '15:00';
ALTER TABLE "branches" ADD COLUMN "checkInEnabled" BOOLEAN NOT NULL DEFAULT true;

-- 3. The device enrollment number that links a fingerprint punch to a person.
ALTER TABLE "factory_employees" ADD COLUMN "scannerUserId" TEXT;
CREATE UNIQUE INDEX "factory_employees_scannerUserId_key" ON "factory_employees"("scannerUserId");

-- 4. OTP for pairing a branch's check-in device (code goes to the shop's phone).
CREATE TABLE "branch_otp_codes" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "codeHash" TEXT,
    "token" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branch_otp_codes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "branch_otp_codes_branchId_idx" ON "branch_otp_codes"("branchId");
ALTER TABLE "branch_otp_codes" ADD CONSTRAINT "branch_otp_codes_branchId_fkey"
    FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. A tablet/phone that finished the OTP pairing for one branch.
CREATE TABLE "branch_checkin_devices" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "label" TEXT,
    "userAgent" TEXT,
    "lastSeenAt" TIMESTAMP(3),
    "lastSeenIp" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "pairedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "branch_checkin_devices_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "branch_checkin_devices_branchId_idx" ON "branch_checkin_devices"("branchId");
ALTER TABLE "branch_checkin_devices" ADD CONSTRAINT "branch_checkin_devices_branchId_fkey"
    FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 6. The punches themselves. Append-only and deliberately NOT unique per
--    (employee, day) — one device is shared by everyone at the shop and a
--    person can punch more than twice a day.
CREATE TABLE "branch_check_ins" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "workDate" DATE NOT NULL,
    "direction" "PunchDirection" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "source" "CheckInSource" NOT NULL DEFAULT 'BRANCH_SELFIE',
    "selfieUrl" TEXT,
    "lateMinutes" INTEGER,
    "earlyOutMinutes" INTEGER,
    "deviceId" TEXT,
    "ip" TEXT,
    "note" TEXT,
    "recordedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branch_check_ins_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "branch_check_ins_workDate_idx" ON "branch_check_ins"("workDate");
CREATE INDEX "branch_check_ins_employeeId_workDate_idx" ON "branch_check_ins"("employeeId", "workDate");
CREATE INDEX "branch_check_ins_branchId_workDate_idx" ON "branch_check_ins"("branchId", "workDate");
ALTER TABLE "branch_check_ins" ADD CONSTRAINT "branch_check_ins_employeeId_fkey"
    FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "branch_check_ins" ADD CONSTRAINT "branch_check_ins_branchId_fkey"
    FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "branch_check_ins" ADD CONSTRAINT "branch_check_ins_deviceId_fkey"
    FOREIGN KEY ("deviceId") REFERENCES "branch_checkin_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "branch_check_ins" ADD CONSTRAINT "branch_check_ins_recordedByUserId_fkey"
    FOREIGN KEY ("recordedByUserId") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 7. Fingerprint punches. employeeId stays null for an enrollment number
--    nobody has mapped yet, so the ingest endpoint never has to drop data.
CREATE TABLE "factory_punches" (
    "id" TEXT NOT NULL,
    "scannerUserId" TEXT NOT NULL,
    "employeeId" TEXT,
    "workDate" DATE NOT NULL,
    "direction" "PunchDirection",
    "at" TIMESTAMP(3) NOT NULL,
    "deviceSerial" TEXT,
    "source" "CheckInSource" NOT NULL DEFAULT 'FINGERPRINT',
    "raw" JSONB,
    "recordedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "factory_punches_pkey" PRIMARY KEY ("id")
);
-- The bridge re-sends recent punches on every poll, so identical
-- (person, instant) pairs collapse instead of duplicating.
CREATE UNIQUE INDEX "factory_punches_scannerUserId_at_key" ON "factory_punches"("scannerUserId", "at");
CREATE INDEX "factory_punches_workDate_idx" ON "factory_punches"("workDate");
CREATE INDEX "factory_punches_employeeId_workDate_idx" ON "factory_punches"("employeeId", "workDate");
ALTER TABLE "factory_punches" ADD CONSTRAINT "factory_punches_employeeId_fkey"
    FOREIGN KEY ("employeeId") REFERENCES "factory_employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "factory_punches" ADD CONSTRAINT "factory_punches_recordedByUserId_fkey"
    FOREIGN KEY ("recordedByUserId") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
