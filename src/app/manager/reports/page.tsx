import Workspace from "@/components/common/workspace";
import ManagerReportsContent from "@/components/manager/manager-reports";

export default function ManagerReports() {
  return (
    <Workspace role="manager" title="Reports" description="Review hospital operations and performance.">
      <ManagerReportsContent />
    </Workspace>
  );
}
