-- AlterTable: partial-month payroll proration markers
ALTER TABLE "employees" ADD COLUMN "hireDate" TIMESTAMP(3);
ALTER TABLE "employees" ADD COLUMN "resignDate" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "factory_employees" ADD COLUMN "hireDate" TIMESTAMP(3);
ALTER TABLE "factory_employees" ADD COLUMN "resignDate" TIMESTAMP(3);
