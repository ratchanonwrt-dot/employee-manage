import { Suspense } from "react";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import AttendanceClient from "@/components/AttendanceClient";

export default async function AttendancePage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);

  if (!hasPermission(permissions, "attendance.view")) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-gray-500">
        คุณไม่มีสิทธิ์ดูข้อมูลเวลาเข้า-ออกงาน
      </div>
    );
  }

  return (
    <Suspense>
      <AttendanceClient
        canEdit={hasPermission(permissions, "attendance.edit")}
        canManageDevices={hasPermission(permissions, "attendance.device.manage")}
        canGenerateAdjustments={hasPermission(permissions, "attendance.adjustment.generate")}
        canManageAllowedEmployees={hasPermission(permissions, "employee.edit.allowedBranches")}
        canEditBranchLogins={hasPermission(permissions, "branch.edit.checkInTimes")}
      />
    </Suspense>
  );
}
