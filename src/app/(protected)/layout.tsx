import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Nav from "@/components/Nav";
import DailyAttendanceAlert from "@/components/DailyAttendanceAlert";
import PosBranchNotice from "@/components/PosBranchNotice";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    return <>{children}</>;
  }

  const role = session.user.role!;
  const permissions = await getPermissionMap(role);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Nav role={role} name={session.user.name ?? ""} permissions={permissions} />
      <div className="flex-1 bg-gray-50 p-4 md:p-6">
        <DailyAttendanceAlert canReview={hasPermission(permissions, "attendance.adjustment.generate")} />
        <PosBranchNotice />
        {children}
      </div>
    </div>
  );
}
