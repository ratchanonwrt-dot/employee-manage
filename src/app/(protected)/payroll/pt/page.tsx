import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import PtPayrollClient from "@/components/PtPayrollClient";

export default async function PtPayrollPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);

  return (
    <PtPayrollClient
      canClose={hasPermission(permissions, "payroll.period.close")}
      canConfirmBranch={hasPermission(permissions, "payroll.branchReview.confirm")}
      canReopen={hasPermission(permissions, "payroll.period.reopen")}
    />
  );
}
