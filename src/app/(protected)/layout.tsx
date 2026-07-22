import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Nav from "@/components/Nav";
import { getPermissionMap } from "@/lib/rolePermissions";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    return <>{children}</>;
  }

  const role = session.user.role!;
  const isSuperAdmin = session.user.isSuperAdmin ?? false;
  const permissions = await getPermissionMap(role, isSuperAdmin);

  return (
    <div className="flex min-h-screen">
      <Nav role={role} name={session.user.name ?? ""} permissions={permissions} isSuperAdmin={isSuperAdmin} />
      <div className="flex-1 bg-gray-50 p-6">{children}</div>
    </div>
  );
}
