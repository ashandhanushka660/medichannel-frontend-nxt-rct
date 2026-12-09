import Workspace from "@/components/common/workspace";
import ManagerReception from "@/components/manager/manager-reception";

export default function ReceptionPage() {
  return (
    <Workspace role="manager" title="Reception" description="Manage today's appointments and patient check-ins.">
      <ManagerReception />
    </Workspace>
  );
}
