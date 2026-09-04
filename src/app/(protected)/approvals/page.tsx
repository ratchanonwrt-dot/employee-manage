import { Suspense } from "react";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import ApprovalsClient from "@/components/ApprovalsClient";

export default async function ApprovalsPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);

  return (
    <Suspense>
      <ApprovalsClient canApprove={hasPermission(permissions, "payroll.entryApproval.approve")} />
    </Suspense>
  );
}
