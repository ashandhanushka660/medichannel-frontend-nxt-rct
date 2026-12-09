"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api";
import { connectStompSubscriptions } from "@/lib/stomp-client";

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  message: string;
  appointmentId: string | null;
  read: boolean;
  createdAt: string;
};

type Role = "patient" | "doctor" | "manager" | "admin";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseNotification(item: unknown): NotificationItem | null {
  if (
    !isRecord(item) ||
    typeof item.id !== "string" ||
    typeof item.title !== "string" ||
    typeof item.message !== "string" ||
    typeof item.createdAt !== "string"
  ) {
    return null;
  }
  return {
    id: item.id,
    type: typeof item.type === "string" ? item.type : "INFO",
    title: item.title,
    message: item.message,
    appointmentId: typeof item.appointmentId === "string" ? item.appointmentId : null,
    read: item.read === true,
    createdAt: item.createdAt,
  };
}

function parseNotifications(value: unknown): NotificationItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(parseNotification)
    .filter((item): item is NotificationItem => item !== null);
}

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function NotificationsBell({ role }: { role: Role }) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [acting, setActing] = useState(false);
  const [toast, setToast] = useState<NotificationItem | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const unreadCount = items.filter((item) => !item.read).length;

  const showToast = useCallback((notification: NotificationItem) => {
    setToast(notification);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 6000);
  }, []);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await apiRequest<unknown>("notifications");
      setItems(parseNotifications(data));
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to load notifications."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    const initialTimer = window.setTimeout(() => {
      if (active) void loadNotifications();
    }, 0);
    const pollTimer = window.setInterval(() => {
      if (active) void loadNotifications();
    }, 20_000);

    const disconnect = connectStompSubscriptions([
      {
        destination: "/user/queue/notifications",
        onMessage: (frame) => {
          if (!active) return;
          try {
            const parsed = parseNotification(JSON.parse(frame.body));
            if (!parsed) return;
            setItems((current) =>
              current.some((entry) => entry.id === parsed.id)
                ? current
                : [parsed, ...current]
            );
            if (!parsed.read) showToast(parsed);
          } catch {
            // Ignore malformed live notifications; polling will reconcile.
          }
        },
      },
    ]);

    return () => {
      active = false;
      window.clearTimeout(initialTimer);
      window.clearInterval(pollTimer);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      disconnect();
    };
  }, [loadNotifications, showToast]);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  async function markRead(id: string) {
    setActing(true);
    try {
      await apiRequest<unknown>(`notifications/${encodeURIComponent(id)}/read`, {
        method: "PATCH",
      });
      setItems((current) =>
        current.map((item) => (item.id === id ? { ...item, read: true } : item))
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to update notification."
      );
    } finally {
      setActing(false);
    }
  }

  async function markAllRead() {
    setActing(true);
    try {
      await apiRequest<unknown>("notifications/read-all", {
        method: "PATCH",
      });
      setItems((current) => current.map((item) => ({ ...item, read: true })));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to mark notifications read."
      );
    } finally {
      setActing(false);
    }
  }

  const consultationHref = (appointmentId: string) =>
    role === "doctor"
      ? `/doctor/consultation?appointmentId=${encodeURIComponent(appointmentId)}`
      : role === "patient"
        ? `/consultation?appointmentId=${encodeURIComponent(appointmentId)}`
        : null;

  return (
    <div className="workspace-notifications" ref={containerRef}>
      <button
        type="button"
        className="workspace-notifications__button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
        onClick={() => {
          setOpen((current) => !current);
          if (!open) void loadNotifications();
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="workspace-notifications__icon"
        >
          <path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5" />
          <path d="M9 17a3 3 0 0 0 6 0" />
        </svg>
        <span>Alerts</span>
        {unreadCount > 0 && (
          <span className="workspace-notifications__badge">{unreadCount}</span>
        )}
      </button>

      {open && (
        <div
          className="workspace-notifications__panel"
          role="dialog"
          aria-label="In-app notifications"
        >
          <div className="workspace-notifications__head">
            <div>
              <strong>Notifications</strong>
              <span>
                {unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}
              </span>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                className="secondary-button"
                disabled={acting}
                onClick={() => void markAllRead()}
              >
                Mark all read
              </button>
            )}
          </div>

          {error && (
            <p className="workspace-inline-error" role="alert">
              {error}
            </p>
          )}

          {loading ? (
            <p className="workspace-notifications__empty" role="status">
              Loading notifications…
            </p>
          ) : items.length === 0 ? (
            <p className="workspace-notifications__empty">
              No notifications yet.
            </p>
          ) : (
            <ul className="workspace-notifications__list">
              {items.slice(0, 20).map((item) => {
                const href = item.appointmentId
                  ? consultationHref(item.appointmentId)
                  : null;
                return (
                  <li
                    key={item.id}
                    className={`workspace-notifications__item${item.read ? "" : " is-unread"}`}
                  >
                    <div className="workspace-notifications__item-top">
                      <strong>{item.title}</strong>
                      <span>{formatTime(item.createdAt)}</span>
                    </div>
                    <p>{item.message}</p>
                    <div className="workspace-notifications__item-actions">
                      {href && (
                        <Link
                          href={href}
                          className="text-xs font-semibold text-blue-700"
                          onClick={() => setOpen(false)}
                        >
                          Open consultation →
                        </Link>
                      )}
                      {!item.read && (
                        <button
                          type="button"
                          className="text-xs font-semibold text-slate-600 underline"
                          disabled={acting}
                          onClick={() => void markRead(item.id)}
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {toast && (
        <div className="workspace-notifications__toast" role="status" aria-live="polite">
          <div>
            <strong>{toast.title}</strong>
            <p>{toast.message}</p>
          </div>
          <button
            type="button"
            className="text-xs font-semibold underline"
            onClick={() => setToast(null)}
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
