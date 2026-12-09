import Workspace from "@/components/common/workspace";
import ConsultationRoom from "@/components/consultation/consultation-room";

export default function ConsultationPage() {
  return (
    <Workspace
      role="patient"
      title="Online Consultation"
      description="Access your private online consultation with your treating doctor."
    >
      <ConsultationRoom role="patient" />
    </Workspace>
  );
}
