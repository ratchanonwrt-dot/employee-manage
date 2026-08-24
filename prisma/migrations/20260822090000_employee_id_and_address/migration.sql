-- Add nationalId (เลขบัตรประชาชน) and address (ที่อยู่) to every employee
-- category — plain optional text fields, no format/uniqueness enforced,
-- matching this app's existing convention for name/phone.

ALTER TABLE "employees" ADD COLUMN "nationalId" TEXT;
ALTER TABLE "employees" ADD COLUMN "address" TEXT;

ALTER TABLE "factory_employees" ADD COLUMN "nationalId" TEXT;
ALTER TABLE "factory_employees" ADD COLUMN "address" TEXT;

ALTER TABLE "office_employees" ADD COLUMN "nationalId" TEXT;
ALTER TABLE "office_employees" ADD COLUMN "address" TEXT;
