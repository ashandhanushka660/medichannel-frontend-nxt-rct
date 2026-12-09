import Workspace from "@/components/common/workspace";
import ConsultationRoom from "@/components/consultation/consultation-room";

export default function DoctorConsultation() {
  return (
    <Workspace role="doctor" title="Consultations" description="Manage online consultations and clinical records.">
      <ConsultationRoom role="doctor" />
    </Workspace>
  );
}
