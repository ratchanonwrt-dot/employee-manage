import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { canEditPermissionMatrix } from "@/lib/rolePermissions";
import PermissionMatrix from "@/components/PermissionMatrix";

export default async function PermissionsPage() {
  const session = await getServerSession(authOptions);
  const isSuperAdmin = session!.user.isSuperAdmin ?? false;
  if (!canEditPermissionMatrix(isSuperAdmin)) redirect("/dashboard");

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">ตั้งค่าสิทธิ์การใช้งาน</h1>
      <p className="mb-6 text-sm text-gray-500">
        กำหนดว่าแต่ละ role (Manager / HR / Officer) ทำอะไรได้บ้าง — ติ๊กเพื่อเปิด/ปิดสิทธิ์ บันทึกอัตโนมัติทันทีที่ติ๊ก
      </p>
      <PermissionMatrix />
    </div>
  );
}
