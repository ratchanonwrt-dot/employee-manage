-- Opening day of a not-yet-open branch (see Branch.opensFrom in schema.prisma)
ALTER TABLE "branches" ADD COLUMN "opensFrom" DATE;
