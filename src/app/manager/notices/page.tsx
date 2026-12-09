import Workspace from "@/components/common/workspace";
import ManagerNotices from "@/components/manager/manager-notices";

export default function ManagerNoticesPage() {
  return (
    <Workspace
      role="manager"
      title="Hospital Notices"
      description="Publish clear, timely information for patients and visitors."
    >
      <ManagerNotices />
    </Workspace>
  );
}
