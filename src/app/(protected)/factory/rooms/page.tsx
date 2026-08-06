import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import AddFactoryRoomForm from "@/components/AddFactoryRoomForm";
import FactoryRoomRow from "@/components/FactoryRoomRow";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";

export default async function FactoryRoomsPage() {
  const session = await getServerSession(authOptions);
  const role = session!.user.role!;
  const permissions = await getPermissionMap(role);

  const [rooms, unassignedEmployees] = await Promise.all([
    prisma.factoryRoom.findMany({
      include: {
        occupants: { where: { isActive: true }, select: { id: true, name: true, team: { select: { name: true } } } },
        headOccupant: { select: { id: true, name: true } },
      },
      orderBy: { roomNumber: "asc" },
    }),
    prisma.factoryEmployee.findMany({
      where: { isActive: true, roomId: null },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const canAssign = hasPermission(permissions, "factory.employee.edit.room");
  const outsideRooms = rooms.filter((r) => r.location === "OUTSIDE_FACTORY");
  const insideRooms = rooms.filter((r) => r.location === "INSIDE_FACTORY");

  return (
    <div>
      <h1 className="mb-1 text-2xl font-extrabold text-gray-800">ห้องพักโรงงาน ({rooms.length} ห้อง)</h1>
      <p className="mb-6 text-sm text-gray-500">ดูว่าห้องไหนว่าง ใครนอนห้องไหน + กรอกบิลค่าน้ำค่าไฟรายเดือนสำหรับห้องนอกโรงงาน</p>

      {hasPermission(permissions, "factory.room.create") && <AddFactoryRoomForm />}

      <div className="mt-6 space-y-6">
        <div>
          <h2 className="mb-3 text-lg font-bold text-gray-800">นอกโรงงาน ({outsideRooms.length} ห้อง)</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {outsideRooms.length === 0 ? (
              <p className="text-gray-400">ยังไม่มีห้อง</p>
            ) : (
              outsideRooms.map((r) => <FactoryRoomRow key={r.id} room={r} permissions={permissions} canAssign={canAssign} unassignedEmployees={unassignedEmployees} />)
            )}
          </div>
        </div>

        <div>
          <h2 className="mb-3 text-lg font-bold text-gray-800">ในโรงงาน ({insideRooms.length} ห้อง)</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {insideRooms.length === 0 ? (
              <p className="text-gray-400">ยังไม่มีห้อง</p>
            ) : (
              insideRooms.map((r) => <FactoryRoomRow key={r.id} room={r} permissions={permissions} canAssign={canAssign} unassignedEmployees={unassignedEmployees} />)
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
