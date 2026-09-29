import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import OfficePayrollClient from "@/components/OfficePayrollClient";

export default async function OfficePayrollPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);

  return (
    <OfficePayrollClient
      canClose={hasPermission(permissions, "payroll.period.close")}
      canReopen={hasPermission(permissions, "payroll.period.reopen")}
      canEditAdvance={hasPermission(permissions, "office.attendance.edit")}
    />
  );
}
