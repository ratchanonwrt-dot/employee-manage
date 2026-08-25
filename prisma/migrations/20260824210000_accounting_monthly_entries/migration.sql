-- Monthly manual catch-up entries for the ภงด.1 / ประกันสังคม accounting report,
-- covering months before the report can compute the figure live from closed
-- payroll data.

CREATE TABLE "accounting_monthly_entries" (
    "id" TEXT NOT NULL,
    "employeeCategory" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "pndOneAmount" DECIMAL(10,2) NOT NULL,
    "socialSecurityBase" DECIMAL(10,2) NOT NULL,
    "enteredByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounting_monthly_entries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "accounting_monthly_entries_employeeCategory_employeeId_ye_key" ON "accounting_monthly_entries"("employeeCategory", "employeeId", "year", "month");

ALTER TABLE "accounting_monthly_entries" ADD CONSTRAINT "accounting_monthly_entries_enteredByUserId_fkey" FOREIGN KEY ("enteredByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
