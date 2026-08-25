import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import AccountingMonthlyClient from "@/components/AccountingMonthlyClient";

export default async function AccountingMonthlyPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);

  if (!hasPermission(permissions, "report.accountingMonthly.view")) {
    return (
      <div className="mx-auto max-w-md py-24 text-center">
        <p className="text-lg font-bold text-gray-400">ไม่มีสิทธิ์เข้าถึงหน้านี้</p>
      </div>
    );
  }

  return <AccountingMonthlyClient />;
}
