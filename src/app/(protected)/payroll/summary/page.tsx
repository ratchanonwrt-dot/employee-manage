import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import PayrollSummaryClient from "@/components/PayrollSummaryClient";

export default async function PayrollSummaryPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);

  const canViewBranch = hasPermission(permissions, "report.payroll.view");
  const canViewFactory = hasPermission(permissions, "report.factoryPayroll.view");
  const canViewOffice = hasPermission(permissions, "report.officePayroll.view");

  if (!canViewBranch && !canViewFactory && !canViewOffice) {
    return (
      <div className="mx-auto max-w-md py-24 text-center">
        <p className="text-lg font-bold text-gray-400">ไม่มีสิทธิ์เข้าถึงหน้านี้</p>
      </div>
    );
  }

  return (
    <PayrollSummaryClient
      canViewBranch={canViewBranch}
      canViewFactory={canViewFactory}
      canViewOffice={canViewOffice}
      canExportTransferSummary={hasPermission(permissions, "payroll.period.close")}
    />
  );
}
