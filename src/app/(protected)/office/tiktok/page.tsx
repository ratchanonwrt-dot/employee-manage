import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import TiktokCommissionClient from "@/components/TiktokCommissionClient";

export default async function TiktokCommissionPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);

  const canRecord = hasPermission(permissions, "office.tiktok.record");
  const canApprove = hasPermission(permissions, "office.tiktok.approve");

  if (!canRecord && !canApprove) {
    return (
      <div className="mx-auto max-w-md py-24 text-center">
        <p className="text-lg font-bold text-gray-400">ไม่มีสิทธิ์เข้าถึงหน้านี้</p>
      </div>
    );
  }

  return <TiktokCommissionClient canRecord={canRecord} canApprove={canApprove} />;
}
