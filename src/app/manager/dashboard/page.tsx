import Workspace from "@/components/common/workspace";
import ManagerDashboardContent from "@/components/manager/manager-dashboard";

export default function ManagerDashboard() {
  return (
    <Workspace role="manager" title="Today at Lanka Care Hospital" description="Hospital channelling operations overview.">
      <ManagerDashboardContent />
    </Workspace>
  );
}
