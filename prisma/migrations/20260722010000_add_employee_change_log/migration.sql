-- CreateTable
CREATE TABLE "employee_change_logs" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "changedByUserId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "changes" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_change_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_change_logs_employeeId_idx" ON "employee_change_logs"("employeeId");

-- AddForeignKey
ALTER TABLE "employee_change_logs" ADD CONSTRAINT "employee_change_logs_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_change_logs" ADD CONSTRAINT "employee_change_logs_changedByUserId_fkey" FOREIGN KEY ("changedByUserId") REFERENCES "user_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
