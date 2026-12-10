export type WorkflowNotification = {
  notificationId: string;
  type: string;
  title: string;
  message: string;
  appointmentId: string | null;
  read: boolean;
  readAt: string | null;
  createdAt: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isWorkflowNotification(
  value: unknown
): value is WorkflowNotification {
  return (
    isRecord(value) &&
    typeof value.notificationId === "string" &&
    typeof value.type === "string" &&
    typeof value.title === "string" &&
    typeof value.message === "string" &&
    (typeof value.appointmentId === "string" || value.appointmentId === null) &&
    typeof value.read === "boolean" &&
    (typeof value.readAt === "string" || value.readAt === null) &&
    (typeof value.createdAt === "string" || value.createdAt === null)
  );
}

export function sortNotificationsByNewest(
  notifications: WorkflowNotification[]
) {
  return [...notifications].sort((left, right) => {
    const leftTime = Date.parse(left.createdAt ?? "");
    const rightTime = Date.parse(right.createdAt ?? "");
    return (
      (Number.isNaN(rightTime) ? 0 : rightTime) -
      (Number.isNaN(leftTime) ? 0 : leftTime)
    );
  });
}

export function notificationDestination(
  notification: WorkflowNotification
) {
  const consultationTypes = new Set([
    "CALLED",
    "CONSULTATION_STARTED",
    "CONSULTATION_COMPLETED",
    "NEW_CHAT_MESSAGE",
    "SUMMARY_AVAILABLE",
  ]);
  if (notification.appointmentId && consultationTypes.has(notification.type)) {
    return `/consultation?appointmentId=${encodeURIComponent(
      notification.appointmentId
    )}`;
  }
  return "/appointments";
}

export function formatCreatedAt(value: string | null) {
  if (!value) return "Time not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
}
