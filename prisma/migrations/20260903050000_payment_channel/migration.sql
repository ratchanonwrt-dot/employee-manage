-- Who actually receives a person's pay: themselves, cash, or one of five
-- named coworkers who receive on behalf of colleagues without their own
-- bank account. Existing rows default to OWN_ACCOUNT (today's implicit
-- behavior), so nothing changes until someone explicitly picks otherwise.
CREATE TYPE "PaymentChannel" AS ENUM ('CASH', 'OWN_ACCOUNT', 'FLOY', 'DAR', 'WAY', 'YU', 'NAY');

ALTER TABLE "employees" ADD COLUMN "paymentChannel" "PaymentChannel" NOT NULL DEFAULT 'OWN_ACCOUNT';
ALTER TABLE "factory_employees" ADD COLUMN "paymentChannel" "PaymentChannel" NOT NULL DEFAULT 'OWN_ACCOUNT';
