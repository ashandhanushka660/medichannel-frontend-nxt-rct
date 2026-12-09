import Workspace from "@/components/common/workspace";
import AdminAuditLogs from "@/components/admin/admin-audit-logs";

export default function AuditLogs() {
  return (
    <Workspace role="admin" title="Audit Logs" description="Review administrative and system activity.">
      <AdminAuditLogs />
    </Workspace>
  );
}
