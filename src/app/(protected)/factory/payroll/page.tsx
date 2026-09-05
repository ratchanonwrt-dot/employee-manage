import { Suspense } from "react";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import FactoryPayrollClient from "@/components/FactoryPayrollClient";

export default async function FactoryPayrollPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);

  return (
    <Suspense>
      <FactoryPayrollClient
        canClose={hasPermission(permissions, "payroll.period.close")}
        canEditAdvance={hasPermission(permissions, "factory.attendance.edit")}
        canReopen={hasPermission(permissions, "payroll.period.reopen")}
      />
    </Suspense>
  );
}
