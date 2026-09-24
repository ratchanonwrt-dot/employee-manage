CREATE TABLE "monthly_tax_overrides" (
    "id" TEXT NOT NULL,
    "employeeCategory" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "withholdingTax" DECIMAL(10,2) NOT NULL,
    "note" TEXT,
    "enteredByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "monthly_tax_overrides_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "monthly_tax_overrides_employeeCategory_employeeId_year_month_key" ON "monthly_tax_overrides"("employeeCategory", "employeeId", "year", "month");
ALTER TABLE "monthly_tax_overrides" ADD CONSTRAINT "monthly_tax_overrides_enteredByUserId_fkey" FOREIGN KEY ("enteredByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
