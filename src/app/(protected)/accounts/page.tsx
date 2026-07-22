import { prisma } from "@/lib/prisma";
import AddAccountForm from "@/components/AddAccountForm";
import AccountRow from "@/components/AccountRow";

export default async function AccountsPage() {
  const [accounts, branches] = await Promise.all([
    prisma.userAccount.findMany({ include: { branch: true }, orderBy: { createdAt: "desc" } }),
    prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
  ]);

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">บัญชีผู้ใช้ (Login)</h1>
      <p className="mb-6 text-sm text-gray-500">
        รายชื่อคนที่ล็อกอินเข้าหลังบ้านได้ (HR และผู้จัดการสาขา) — แยกจากรายชื่อ &quot;พนักงาน&quot; ในตารางเวรโดยสิ้นเชิง พนักงานหน้าร้านไม่ต้องมีบัญชีตรงนี้
      </p>

      <AddAccountForm branches={branches} />

      <div className="mt-6 overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">ชื่อ</th>
              <th className="px-4 py-3">อีเมล</th>
              <th className="px-4 py-3">บทบาท</th>
              <th className="px-4 py-3">สาขา</th>
              <th className="px-4 py-3">สถานะ</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <AccountRow key={a.id} account={a} branches={branches} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
