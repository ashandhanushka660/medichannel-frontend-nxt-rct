"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, apiRequest } from "@/lib/api";
import {
  formatCreatedAt,
  isWorkflowNotification,
  notificationDestination,
  sortNotificationsByNewest,
  type WorkflowNotification,
} from "@/lib/notifications";
import styles from "./workspace.module.css";

const PREVIEW_SIZE = 5;

function requestErrorMessage(cause: unknown) {
  if (cause instanceof ApiError) {
    return `${cause.message} (HTTP ${cause.status})`;
  }
  return cause instanceof Error
    ? cause.message
    : "Unable to load your notifications.";
}

export default function NotificationBell() {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<WorkflowNotification[]>(
    []
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function loadNotifications() {
    setLoading(true);
    setError("");
    try {
      const response = await apiRequest<unknown>("notifications");
      if (!Array.isArray(response) || !response.every(isWorkflowNotification)) {
        throw new Error("The notification service returned an invalid response.");
      }
      setNotifications(
        sortNotificationsByNewest(response).slice(0, PREVIEW_SIZE)
      );
    } catch (cause: unknown) {
      setError(requestErrorMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!isOpen) return;

    function closeOnOutsideClick(event: PointerEvent) {
      const target = event.target;
      if (
        target instanceof Node &&
        containerRef.current &&
        !containerRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  async function openNotification(notification: WorkflowNotification) {
    if (!notification.read) {
      try {
        const updated = await apiRequest<unknown>(
          `notifications/${encodeURIComponent(
            notification.notificationId
          )}/read`,
          { method: "PATCH" }
        );
        if (!isWorkflowNotification(updated)) {
          throw new Error(
            "The notification service returned an invalid response."
          );
        }
        setNotifications((current) =>
          current.map((item) =>
            item.notificationId === updated.notificationId ? updated : item
          )
        );
      } catch (cause: unknown) {
        setError(requestErrorMessage(cause));
        return;
      }
    }

    setIsOpen(false);
    router.push(notificationDestination(notification));
  }

  return (
    <div className="workspace-notifications" ref={containerRef}>
      <button
        type="button"
        className={`${styles.patientAlerts} workspace-notifications__button`}
        aria-label="Notifications"
        aria-expanded={isOpen}
        aria-controls="patient-notifications-preview"
        onClick={() => {
          const nextOpen = !isOpen;
          setIsOpen(nextOpen);
          if (nextOpen) void loadNotifications();
        }}
      >
        <span className="workspace-notifications__emoji" aria-hidden="true">
          🔔
        </span>
        <span>Alerts</span>
      </button>

      {isOpen && (
        <section
          id="patient-notifications-preview"
          className="workspace-notifications__panel"
          aria-label="Recent notifications"
        >
          <div className="workspace-notifications__head">
            <div>
              <strong>Recent notifications</strong>
              <span>Newest first</span>
            </div>
            <Link
              href="/notifications"
              className="text-sm font-bold text-blue-700 hover:underline"
              onClick={() => setIsOpen(false)}
            >
              See all
            </Link>
          </div>

          {error && (
            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="text-sm text-red-700" role="alert">
                {error}
              </p>
              <button
                type="button"
                className="text-sm font-bold text-blue-700 hover:underline"
                onClick={() => void loadNotifications()}
                disabled={loading}
              >
                Retry
              </button>
            </div>
          )}
          {loading ? (
            <p className="workspace-notifications__empty">
              Loading recent notifications…
            </p>
          ) : notifications.length === 0 ? (
            <p className="workspace-notifications__empty">
              {error
                ? "Recent notifications are unavailable."
                : "You do not have any notifications yet."}
            </p>
          ) : (
            <ul className="workspace-notifications__list">
              {notifications.map((notification) => (
                <li
                  className={`workspace-notifications__item${notification.read ? "" : " is-unread"}`}
                  key={notification.notificationId}
                >
                  <button
                    className="w-full text-left"
                    type="button"
                    onClick={() => void openNotification(notification)}
                  >
                    <span className="workspace-notifications__item-top">
                      <strong>{notification.title}</strong>
                      <span>{formatCreatedAt(notification.createdAt)}</span>
                    </span>
                    <span className="mt-1 block text-sm leading-5 text-slate-700">
                      {notification.message}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
