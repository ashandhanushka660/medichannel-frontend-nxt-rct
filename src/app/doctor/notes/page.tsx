import Workspace from "@/components/common/workspace";
import { DoctorMedicalRecords } from "@/components/doctor/doctor-medical-records";

export default function DoctorNotesPage() {
  return (
    <Workspace
      role="doctor"
      title="Notes"
      description="Retrieve and update consultation notes for your completed appointments."
    >
      <DoctorMedicalRecords view="notes" />
    </Workspace>
  );
}
