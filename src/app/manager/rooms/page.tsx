import Workspace from "@/components/common/workspace";
import ManagerRooms from "@/components/manager/manager-rooms";

export default function ManagerRoomsPage() {
  return (
    <Workspace
      role="manager"
      title="Manage Rooms"
      description="Create, update, and activate hospital consultation rooms."
    >
      <ManagerRooms />
    </Workspace>
  );
}
