import Workspace from "@/components/common/workspace";
import { DoctorMedicalRecords } from "@/components/doctor/doctor-medical-records";

export default function DoctorPastConsultationsPage() {
  return (
    <Workspace
      role="doctor"
      title="Past consultations"
      description="Review completed appointments, cancellations, and no-shows."
    >
      <DoctorMedicalRecords view="past" />
    </Workspace>
  );
}
