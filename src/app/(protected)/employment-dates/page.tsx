import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import EmploymentDatesClient from "@/components/EmploymentDatesClient";

export default async function EmploymentDatesPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);

  return (
    <EmploymentDatesClient
      canEditBranch={hasPermission(permissions, "employee.edit.employmentDates")}
      canEditFactory={hasPermission(permissions, "factory.employee.edit.employmentDates")}
      canEditOffice={hasPermission(permissions, "office.employee.edit.employmentDates")}
    />
  );
}
