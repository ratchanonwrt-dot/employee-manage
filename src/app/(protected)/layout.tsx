import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Nav from "@/components/Nav";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen">
      <Nav role={session.user.role!} name={session.user.name ?? ""} />
      <div className="flex-1 bg-gray-50 p-6">{children}</div>
    </div>
  );
}
