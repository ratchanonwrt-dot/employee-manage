-- Per-person social security base: worked days x daily rate (see Employee.socialSecurityByWorkedDays)
ALTER TABLE "employees" ADD COLUMN "socialSecurityByWorkedDays" BOOLEAN NOT NULL DEFAULT false;
