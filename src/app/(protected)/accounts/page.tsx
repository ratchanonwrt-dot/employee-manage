import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ALL_ROLES, ROLE_RANK, canAccessAccounts, canManageAccount } from "@/lib/rolePermissions";
import AddAccountForm from "@/components/AddAccountForm";
import AccountRow from "@/components/AccountRow";

export default async function AccountsPage() {
  const session = await getServerSession(authOptions);
  const isSuperAdmin = session!.user.isSuperAdmin ?? false;
  if (!canAccessAccounts(isSuperAdmin)) redirect("/dashboard");

  const accounts = await prisma.userAccount.findMany({ orderBy: { createdAt: "desc" } });
  const assignableRoles = canManageAccount(isSuperAdmin) ? [...ALL_ROLES].sort((a, b) => ROLE_RANK[a] - ROLE_RANK[b]) : [];

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">บัญชีผู้ใช้ (Login)</h1>
      <p className="mb-6 text-sm text-gray-500">
        รายชื่อคนที่ล็อกอินเข้าหลังบ้านได้ (Manager / HR / Officer) — แยกจากรายชื่อ &quot;พนักงาน&quot; ในตารางเวรโดยสิ้นเชิง พนักงานหน้าร้านไม่ต้องมีบัญชีตรงนี้ มีเพียง Super Admin คนเดียวเท่านั้นที่แก้ไขหน้านี้ได้
      </p>

      <AddAccountForm assignableRoles={assignableRoles} />

      <div className="mt-6 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">ชื่อ</th>
              <th className="px-4 py-3">อีเมล</th>
              <th className="px-4 py-3">บทบาท</th>
              <th className="px-4 py-3">สถานะ</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <AccountRow key={a.id} account={a} assignableRoles={assignableRoles} canManageThisAccount={canManageAccount(isSuperAdmin)} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
