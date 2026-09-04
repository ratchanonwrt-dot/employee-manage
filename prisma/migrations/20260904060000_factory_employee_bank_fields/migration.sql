-- FactoryEmployee gets the same bank-detail fields Employee/OfficeEmployee already have.
ALTER TABLE "factory_employees" ADD COLUMN "bankName" TEXT;
ALTER TABLE "factory_employees" ADD COLUMN "bankAccountNumber" TEXT;
ALTER TABLE "factory_employees" ADD COLUMN "bankAccountName" TEXT;
