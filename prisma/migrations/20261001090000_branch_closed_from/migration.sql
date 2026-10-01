-- First closed day of a branch, chosen by HR (see Branch.closedFrom in schema.prisma)
ALTER TABLE "branches" ADD COLUMN "closedFrom" DATE;
