import { Suspense } from "react";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import PayrollClient from "@/components/PayrollClient";

export default async function PayrollPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);

  return (
    <Suspense>
      <PayrollClient
        canClose={hasPermission(permissions, "payroll.period.close")}
        canEditAdvance={hasPermission(permissions, "today.override.edit")}
        canConfirmBranch={hasPermission(permissions, "payroll.branchReview.confirm")}
        canReopen={hasPermission(permissions, "payroll.period.reopen")}
      />
    </Suspense>
  );
}
