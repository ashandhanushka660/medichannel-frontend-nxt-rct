"use client";

import Link from "next/link";
import { Client } from "@stomp/stompjs";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { colomboDateTime } from "@/lib/dates";

type QueueAppointment = {
  appointmentNumber: number;
  appointmentId: string;
  sessionId: string;
  sessionDate: string;
  sessionStartTime: string;
  doctorName: string;
  consultationType?: "ONLINE" | "PHYSICAL";
  status: string;
  estimatedConsultationTime?: string | null;
  minutesPerPatient?: number | null;
};

type QueueSummary = {
  nowServing: number | null;
  nextNumber: number | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseQueueSummary(value: unknown): QueueSummary {
  if (!isRecord(value)) {
    throw new Error("The backend returned invalid live queue data.");
  }

  const parseNumber = (field: "nowServing" | "nextNumber") => {
    const number = value[field];
    if (number === undefined || number === null) return null;
    if (typeof number !== "number" || !Number.isSafeInteger(number) || number < 0) {
      throw new Error("The backend returned an invalid queue number.");
    }
    return number;
  };

  return {
    nowServing: parseNumber("nowServing"),
    nextNumber: parseNumber("nextNumber"),
  };
}

function formatSessionTime(appointment: QueueAppointment) {
  const date = colomboDateTime(
    appointment.sessionDate,
    appointment.sessionStartTime || "00:00"
  );
  if (!date) {
    return `${appointment.sessionDate} ${appointment.sessionStartTime}`;
  }
  return new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatAllocatedTime(value: string | null | undefined) {
  if (!value) return null;
  const [datePart, timePart] = value.split("T");
  if (!datePart || !timePart) return null;
  const time = timePart.split(".")[0];
  if (!time) return null;
  const date = colomboDateTime(datePart, time);
  if (!date) return null;
  return new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export default function PatientQueueTracker({
  appointment,
}: {
  appointment: QueueAppointment;
}) {
  const [summary, setSummary] = useState<QueueSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [connection, setConnection] = useState<"connecting" | "live" | "polling">(
    "connecting"
  );
  const [connectionMessage, setConnectionMessage] = useState("");

  useEffect(() => {
    let active = true;
    let client: Client | null = null;

    async function refresh() {
      try {
        const nextSummary = parseQueueSummary(
          await apiRequest<unknown>(
            `sessions/${encodeURIComponent(appointment.sessionId)}/queue`
          )
        );
        if (active) {
          setSummary(nextSummary);
          setError("");
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to load your live queue."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    async function connectToQueue() {
      try {
        const response = await fetch("/api/realtime/config", {
          cache: "no-store",
          credentials: "same-origin",
        });
        const config: unknown = await response.json();
        if (
          !response.ok ||
          !isRecord(config) ||
          typeof config.websocketUrl !== "string"
        ) {
          throw new Error("Live queue updates are not configured.");
        }

        const socketUrl = new URL(config.websocketUrl);
        if (!["ws:", "wss:"].includes(socketUrl.protocol)) {
          throw new Error("The live queue connection URL is invalid.");
        }
        if (!active) return;

        const queueClient = new Client({
          brokerURL: socketUrl.toString(),
          reconnectDelay: 4000,
          heartbeatIncoming: 10000,
          heartbeatOutgoing: 10000,
          debug: () => {},
          beforeConnect: async () => {
            try {
              const ticket = await apiRequest<unknown>("auth/ws-ticket", {
                method: "POST",
              });
              if (!isRecord(ticket) || typeof ticket.ticket !== "string") {
                throw new Error(
                  "The backend returned an invalid live-update ticket."
                );
              }
              queueClient.connectHeaders = {
                Authorization: `Bearer ${ticket.ticket}`,
              };
            } catch (cause) {
              if (active) {
                setConnection("polling");
                setConnectionMessage(
                  cause instanceof Error
                    ? `${cause.message} The queue will refresh automatically.`
                    : "Live updates are unavailable. The queue will refresh automatically."
                );
              }
              throw cause;
            }
          },
          onConnect: () => {
            if (!active) return;
            setConnection("live");
            setConnectionMessage("");
            queueClient.subscribe(
              `/topic/sessions/${encodeURIComponent(appointment.sessionId)}/queue`,
              (message) => {
                if (!active) return;
                try {
                  setSummary(parseQueueSummary(JSON.parse(message.body)));
                  setError("");
                } catch {
                  setConnectionMessage(
                    "A live queue update could not be read. The queue will refresh automatically."
                  );
                }
              }
            );
          },
          onWebSocketClose: () => {
            if (!active) return;
            setConnection("polling");
            setConnectionMessage(
              "Live updates disconnected. The queue will refresh automatically."
            );
          },
          onWebSocketError: () => {
            if (!active) return;
            setConnection("polling");
            setConnectionMessage(
              "Live updates are unavailable. The queue will refresh automatically."
            );
          },
          onStompError: () => {
            if (!active) return;
            setConnection("polling");
            setConnectionMessage(
              "Live updates are unavailable. The queue will refresh automatically."
            );
          },
        });
        client = queueClient;
        void queueClient.activate();
      } catch (cause) {
        if (active) {
          setConnection("polling");
          setConnectionMessage(
            cause instanceof Error
              ? `${cause.message} The queue will refresh automatically.`
              : "Live updates are unavailable. The queue will refresh automatically."
          );
        }
      }
    }

    void refresh();
    const pollTimer = window.setInterval(() => void refresh(), 30000);
    void connectToQueue();

    return () => {
      active = false;
      window.clearInterval(pollTimer);
      if (client) void client.deactivate();
    };
  }, [appointment.sessionId]);

  const refreshQueue = async () => {
    setRefreshing(true);
    try {
      setSummary(
        parseQueueSummary(
          await apiRequest<unknown>(
            `sessions/${encodeURIComponent(appointment.sessionId)}/queue`
          )
        )
      );
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to load your live queue."
      );
    } finally {
      setRefreshing(false);
    }
  };

  const details = [
    appointment.doctorName,
    formatSessionTime(appointment),
    appointment.status.replaceAll("_", " "),
  ].filter(Boolean);
  const allocatedTime = formatAllocatedTime(
    appointment.estimatedConsultationTime
  );
  const firstVisibleNumber = Math.max(
    1,
    (summary?.nowServing ?? appointment.appointmentNumber) - 2
  );
  const queueSteps = Array.from({ length: 7 }, (_, index) => firstVisibleNumber + index);

  let position = loading ? "Checking live queue…" : "Queue has not started yet.";
  if (appointment.status === "IN_CONSULTATION") {
    position = "Your consultation is in progress.";
  } else if (summary?.nowServing) {
    const ahead = Math.max(0, appointment.appointmentNumber - summary.nowServing);
    position =
      ahead === 0
        ? "You’re next"
        : `${ahead} ${ahead === 1 ? "person" : "people"} ahead of you`;
  } else if (summary?.nextNumber) {
    position = `Queue is in progress · next number #${summary.nextNumber}`;
  }

  return (
    <section
      className="patient-queue"
      aria-live="polite"
      aria-label="Your appointment queue"
    >
      <div className="patient-queue__details">
        <p className="patient-queue__eyebrow">
          <span aria-hidden="true" />
          Today&apos;s queue
        </p>
        <h2>You are number {appointment.appointmentNumber}</h2>
        <p className="patient-queue__meta">{details.join(" · ")}</p>
        <p className="patient-queue__position">{position}</p>
        {allocatedTime && (
          <p className="patient-queue__slot">
            Allocated consultation time: <strong>{allocatedTime}</strong>
            {appointment.minutesPerPatient
              ? ` · ${appointment.minutesPerPatient} minutes`
              : ""}
          </p>
        )}
        <p className="patient-queue__connection" role="status">
          {connection === "live" ? "Live queue updates on" : "Automatic refresh on"}
          {connectionMessage && ` · ${connectionMessage}`}
        </p>
        {error && <p className="patient-queue__error" role="alert">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button
            className="secondary-button patient-queue__refresh"
            type="button"
            onClick={() => void refreshQueue()}
            disabled={loading || refreshing}
          >
            {refreshing ? "Refreshing…" : "Refresh queue"}
          </button>
          {appointment.status === "IN_CONSULTATION" && (
            <Link
              className="primary-button"
              href={`/consultation?appointmentId=${encodeURIComponent(appointment.appointmentId)}`}
            >
              {appointment.consultationType === "ONLINE"
                ? "Join online consultation"
                : "Open consultation"}
            </Link>
          )}
        </div>
      </div>
      <div className="patient-queue__number">
        <span>Your no.</span>
        <strong>{appointment.appointmentNumber}</strong>
      </div>
      <div className="patient-queue__visual" aria-label="Queue position visualization">
        <p>Queue progress</p>
        <ol>
          {queueSteps.map((number) => (
            <li
              key={number}
              className={[
                "patient-queue__step",
                number === summary?.nowServing ? "is-current" : "",
                number === appointment.appointmentNumber ? "is-you" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-label={[
                `Queue number ${number}`,
                number === summary?.nowServing ? "now serving" : "",
                number === appointment.appointmentNumber ? "your number" : "",
              ]
                .filter(Boolean)
                .join(", ")}
            >
              {number}
            </li>
          ))}
        </ol>
        <div className="patient-queue__legend">
          <span><i className="is-current" /> Now serving</span>
          <span><i className="is-you" /> Your number</span>
        </div>
      </div>
    </section>
  );
}
