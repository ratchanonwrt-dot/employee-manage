-- ตัวแทนรับเงินโอน managed by HR (replaces the hard-coded FLOY..CHO enum agents)
-- AlterEnum
ALTER TYPE "PaymentChannel" ADD VALUE 'AGENT';

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "paymentAgentId" TEXT;

-- AlterTable
ALTER TABLE "factory_employees" ADD COLUMN     "paymentAgentId" TEXT;

-- CreateTable
CREATE TABLE "payment_agents" (
    "id" TEXT NOT NULL,
    "nickname" TEXT NOT NULL,
    "holderEmployeeId" TEXT,
    "holderFactoryEmployeeId" TEXT,
    "legacyChannel" "PaymentChannel",
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_agents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_agents_holderEmployeeId_key" ON "payment_agents"("holderEmployeeId");

-- CreateIndex
CREATE UNIQUE INDEX "payment_agents_holderFactoryEmployeeId_key" ON "payment_agents"("holderFactoryEmployeeId");

-- CreateIndex
CREATE UNIQUE INDEX "payment_agents_legacyChannel_key" ON "payment_agents"("legacyChannel");

-- AddForeignKey
ALTER TABLE "payment_agents" ADD CONSTRAINT "payment_agents_holderEmployeeId_fkey" FOREIGN KEY ("holderEmployeeId") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_agents" ADD CONSTRAINT "payment_agents_holderFactoryEmployeeId_fkey" FOREIGN KEY ("holderFactoryEmployeeId") REFERENCES "factory_employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_paymentAgentId_fkey" FOREIGN KEY ("paymentAgentId") REFERENCES "payment_agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_employees" ADD CONSTRAINT "factory_employees_paymentAgentId_fkey" FOREIGN KEY ("paymentAgentId") REFERENCES "payment_agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

