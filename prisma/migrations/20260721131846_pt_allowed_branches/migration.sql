-- CreateTable
CREATE TABLE "pt_allowed_branches" (
    "staffId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,

    CONSTRAINT "pt_allowed_branches_pkey" PRIMARY KEY ("staffId","branchId")
);

-- AddForeignKey
ALTER TABLE "pt_allowed_branches" ADD CONSTRAINT "pt_allowed_branches_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pt_allowed_branches" ADD CONSTRAINT "pt_allowed_branches_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
