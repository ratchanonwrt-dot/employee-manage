-- CreateTable
CREATE TABLE "transport_advance_payments" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "coverStart" DATE NOT NULL,
    "coverEnd" DATE NOT NULL,
    "note" TEXT,
    "recordedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transport_advance_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "transport_advance_payments_employeeId_idx" ON "transport_advance_payments"("employeeId");

-- AddForeignKey
ALTER TABLE "transport_advance_payments" ADD CONSTRAINT "transport_advance_payments_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transport_advance_payments" ADD CONSTRAINT "transport_advance_payments_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
