import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import AddHousingRoomForm from "@/components/AddHousingRoomForm";
import HousingRoomRow from "@/components/HousingRoomRow";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";

export default async function HousingPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);

  const [rooms, unassignedEmployees] = await Promise.all([
    prisma.staffRoom.findMany({
      include: {
        occupants: { where: { isActive: true }, select: { id: true, name: true } },
        headOccupant: { select: { id: true, name: true } },
      },
      orderBy: { roomNumber: "asc" },
    }),
    prisma.employee.findMany({
      where: { isActive: true, employeeType: "ROTATING", roomId: null },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const canAssign = hasPermission(permissions, "employee.edit.room");
  const taopoonRooms = rooms.filter((r) => r.building === "TAOPOON");
  const newBuildingRooms = rooms.filter((r) => r.building === "NEW_BUILDING");

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">ที่พักพนักงานสาขา (หอ) ({rooms.length} ห้อง)</h1>
      <p className="mb-6 text-sm text-gray-500">
        สำหรับพนักงาน ROTATING (หอ) เท่านั้น — ดูว่าห้องไหนว่าง ใครนอนห้องไหน + กรอกบิลค่าน้ำค่าไฟรายเดือน (บริษัทออก 500 ที่เหลือหารทุกคนในห้อง)
      </p>

      {hasPermission(permissions, "housing.room.create") && <AddHousingRoomForm />}

      <div className="mt-6 space-y-6">
        <div>
          <h2 className="mb-3 text-lg font-bold text-gray-800">ตึกเตาปูน ({taopoonRooms.length} ห้อง)</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {taopoonRooms.length === 0 ? (
              <p className="text-gray-400">ยังไม่มีห้อง</p>
            ) : (
              taopoonRooms.map((r) => <HousingRoomRow key={r.id} room={r} permissions={permissions} canAssign={canAssign} unassignedEmployees={unassignedEmployees} />)
            )}
          </div>
        </div>

        <div>
          <h2 className="mb-3 text-lg font-bold text-gray-800">ตึกใหม่ ({newBuildingRooms.length} ห้อง)</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {newBuildingRooms.length === 0 ? (
              <p className="text-gray-400">ยังไม่มีห้อง</p>
            ) : (
              newBuildingRooms.map((r) => <HousingRoomRow key={r.id} room={r} permissions={permissions} canAssign={canAssign} unassignedEmployees={unassignedEmployees} />)
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
