"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Workspace from "@/components/common/workspace";
import { ApiError, apiRequest } from "@/lib/api";
import { connectStompSubscriptions } from "@/lib/stomp-client";
import type { IMessage } from "@stomp/stompjs";

type WorkflowNotification = {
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

function isWorkflowNotification(value: unknown): value is WorkflowNotification {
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

function mergeNotification(
  current: WorkflowNotification[],
  incoming: WorkflowNotification
) {
  return [
    incoming,
    ...current.filter(
      (notification) =>
        notification.notificationId !== incoming.notificationId
    ),
  ].sort((left, right) =>
    (right.createdAt ?? "").localeCompare(left.createdAt ?? "")
  );
}

function requestErrorMessage(cause: unknown, fallback: string) {
  if (cause instanceof ApiError) {
    return `${cause.message} (HTTP ${cause.status})`;
  }
  return cause instanceof Error ? cause.message : fallback;
}

function notificationDestination(notification: WorkflowNotification) {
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

function formatCreatedAt(value: string | null) {
  if (!value) return "Time not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

export default function NotificationsPage() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<WorkflowNotification[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [readingId, setReadingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [connectionState, setConnectionState] = useState<
    "connected" | "offline" | null
  >(null);
  const mountedRef = useRef(false);
  const requestPendingRef = useRef(false);
  const unreadCount = notifications.filter(
    (notification) => !notification.read
  ).length;

  const loadNotifications = useCallback(async () => {
    if (requestPendingRef.current) return;
    requestPendingRef.current = true;

    try {
      const response = await apiRequest<WorkflowNotification[]>("notifications");
      if (!Array.isArray(response) || !response.every(isWorkflowNotification)) {
        throw new Error("The notification service returned an invalid response.");
      }
      if (mountedRef.current) {
        setNotifications(response);
        setError("");
      }
    } catch (cause: unknown) {
      if (mountedRef.current) {
        setError(
          requestErrorMessage(cause, "Unable to load your notifications.")
        );
      }
    } finally {
      requestPendingRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  function refreshNotifications() {
    if (requestPendingRef.current) return;
    setRefreshing(true);
    setError("");
    void loadNotifications();
  }

  useEffect(() => {
    mountedRef.current = true;
    let active = true;

    const disconnect = connectStompSubscriptions(
      [
        {
          destination: "/user/queue/notifications",
          onMessage: (message: IMessage) => {
            let payload: unknown;
            try {
              payload = JSON.parse(message.body);
            } catch {
              if (active) {
                setError("A live notification could not be read.");
              }
              return;
            }
            if (!isWorkflowNotification(payload)) {
              if (active) {
                setError("The notification service sent an invalid update.");
              }
              return;
            }
            if (active) {
              setNotifications((current) =>
                mergeNotification(current, payload)
              );
            }
          },
        },
      ],
      (live) => {
        if (active) setConnectionState(live ? "connected" : "offline");
      }
    );

    const initialLoadId = window.setTimeout(() => {
      void loadNotifications();
    }, 0);
    const intervalId = window.setInterval(
      () => void loadNotifications(),
      30_000
    );

    return () => {
      active = false;
      mountedRef.current = false;
      window.clearTimeout(initialLoadId);
      window.clearInterval(intervalId);
      disconnect();
    };
  }, [loadNotifications]);

  async function markAsRead(notification: WorkflowNotification) {
    if (notification.read) return;
    setReadingId(notification.notificationId);
    setError("");
    try {
      const updated = await apiRequest<WorkflowNotification>(
        `notifications/${encodeURIComponent(
          notification.notificationId
        )}/read`,
        { method: "PATCH" }
      );
      if (!isWorkflowNotification(updated)) {
        throw new Error("The notification service returned an invalid response.");
      }
      setNotifications((current) =>
        current.map((item) =>
          item.notificationId === updated.notificationId ? updated : item
        )
      );
    } catch (cause: unknown) {
      setError(
        requestErrorMessage(cause, "Unable to mark this notification as read.")
      );
    } finally {
      setReadingId(null);
    }
  }

  async function markAllAsRead() {
    setMarkingAllRead(true);
    setError("");
    setMessage("");
    try {
      await apiRequest("notifications/read-all", { method: "PATCH" });
      setNotifications((current) =>
        current.map((notification) => ({ ...notification, read: true }))
      );
      setMessage("All notifications are marked as read.");
    } catch (cause: unknown) {
      setError(
        requestErrorMessage(cause, "Unable to mark all notifications as read.")
      );
    } finally {
      setMarkingAllRead(false);
    }
  }

  async function openNotification(notification: WorkflowNotification) {
    if (!notification.read) await markAsRead(notification);
    router.push(notificationDestination(notification));
  }

  return (
    <Workspace
      role="patient"
      title="Notifications"
      description="Appointment updates and messages from your care team."
    >
      <div className="grid gap-4">
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Your alerts</h2>
              <p className="mt-1 text-sm text-slate-600" aria-live="polite">
                {unreadCount === 0
                  ? "You are all caught up."
                  : `${unreadCount} unread ${
                      unreadCount === 1 ? "notification" : "notifications"
                    }`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="secondary-button"
                onClick={refreshNotifications}
                disabled={refreshing}
              >
                {refreshing ? "Refreshing…" : "Refresh"}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => void markAllAsRead()}
                disabled={unreadCount === 0 || markingAllRead}
              >
                {markingAllRead ? "Saving…" : "Mark all as read"}
              </button>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500" role="status">
            {connectionState === "connected"
              ? "Live notifications connected."
              : connectionState === "offline"
                ? "Live updates are unavailable; this list refreshes automatically."
                : "Connecting to live notifications…"}
          </p>
        </section>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            {message}
          </p>
        )}
        {loading ? (
          <p className="card text-sm text-slate-600">
            Loading your notifications…
          </p>
        ) : notifications.length === 0 ? (
          <p className="card text-sm text-slate-600">
            You do not have any notifications yet.
          </p>
        ) : (
          <div className="grid gap-3">
            {notifications.map((notification) => (
              <article
                key={notification.notificationId}
                className={`card ${
                  notification.read
                    ? "border-slate-200 opacity-90"
                    : "border-blue-300 bg-blue-50/40"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold">{notification.title}</h3>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
                      {notification.message}
                    </p>
                    <time
                      className="mt-2 block text-xs text-slate-500"
                      dateTime={notification.createdAt ?? undefined}
                    >
                      {formatCreatedAt(notification.createdAt)}
                    </time>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                      notification.read
                        ? "bg-slate-100 text-slate-600"
                        : "bg-blue-100 text-blue-800"
                    }`}
                  >
                    {notification.read ? "Read" : "Unread"}
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    className="text-sm font-semibold text-blue-700 underline"
                    onClick={() => void openNotification(notification)}
                  >
                    {notification.type === "CONSULTATION_STARTED" ||
                    notification.type === "NEW_CHAT_MESSAGE"
                      ? "Open consultation"
                      : "View appointment"}
                  </button>
                  {!notification.read && (
                    <button
                      type="button"
                      className="text-sm font-medium text-slate-600 underline"
                      onClick={() => void markAsRead(notification)}
                      disabled={readingId === notification.notificationId}
                    >
                      {readingId === notification.notificationId
                        ? "Saving…"
                        : "Mark as read"}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </Workspace>
  );
}
