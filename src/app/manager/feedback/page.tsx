import Workspace from "@/components/common/workspace";
import ManagerFeedback from "@/components/manager/manager-feedback";

export default function ManagerFeedbackPage() {
  return (
    <Workspace
      role="manager"
      title="Patient Feedback"
      description="Review patient ratings and manage publication status."
    >
      <ManagerFeedback />
    </Workspace>
  );
}
