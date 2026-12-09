import Workspace from "@/components/common/workspace";
import ManagerSessionManagement from "@/components/manager/manager-sessions";

export default function ManagerSessions() {
  return (
    <Workspace role="manager" title="Manage Sessions" description="Create and manage hospital channelling sessions.">
      <ManagerSessionManagement />
    </Workspace>
  );
}
