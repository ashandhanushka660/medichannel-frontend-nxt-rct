import Workspace from "@/components/common/workspace";
import ManagerDoctorsContent from "@/components/manager/manager-doctors";

export default function ManagerDoctors() {
  return (
    <Workspace role="manager" title="Manage Doctors" description="Manage doctor profiles and specialisations.">
      <ManagerDoctorsContent />
    </Workspace>
  );
}
