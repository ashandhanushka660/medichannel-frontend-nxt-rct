"use client";

import { Client } from "@stomp/stompjs";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ApiError, apiRequest } from "@/lib/api";
import {
  EMPTY_SUMMARY_FORM,
  parseConsultationSummary,
  summaryFormFrom,
  type ConsultationSummary,
  type SummaryForm,
} from "@/lib/consultation-summary";

type Role = "patient" | "doctor";
type ConsultationAppointment = {
  appointmentId: string;
  bookingReference: string;
  appointmentNumber: number | null;
  patientName: string;
  doctorName: string;
  specialisation: string;
  sessionDate: string;
  sessionStartTime: string;
  consultationType: "ONLINE" | "PHYSICAL";
  roomNumber: string | null;
  status: string;
  paymentStatus: string;
  acceptanceStatus: string | null;
};
type FollowUpSession = {
  sessionId: string;
  doctorName: string;
  sessionDate: string;
  startTime: string;
  consultationType: "ONLINE" | "PHYSICAL";
  doctorAvailable: boolean;
  status: string;
  remainingAppointments: number;
  feeLkr: number;
};
type ChatMessage = {
  messageId: string;
  appointmentId: string;
  senderRole: string;
  senderName: string;
  content: string;
  sentAt: string;
};
type PatientReview = {
  reviewId: string;
  appointmentId: string;
  rating: number;
  comment: string | null;
  moderationStatus: string;
  createdAt: string;
};
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function parseAppointment(value: unknown): ConsultationAppointment {
  if (
    !isRecord(value) ||
    typeof value.appointmentId !== "string" ||
    typeof value.status !== "string" ||
    typeof value.paymentStatus !== "string" ||
    (value.consultationType !== "ONLINE" && value.consultationType !== "PHYSICAL")
  ) {
    throw new Error("The backend returned incomplete appointment data.");
  }
  return {
    appointmentId: value.appointmentId,
    bookingReference: optionalString(value.bookingReference) ?? value.appointmentId,
    appointmentNumber:
      typeof value.appointmentNumber === "number" &&
      Number.isSafeInteger(value.appointmentNumber)
        ? value.appointmentNumber
        : null,
    patientName: optionalString(value.patientName) ?? "Patient",
    doctorName: optionalString(value.doctorName) ?? "Treating doctor",
    specialisation: optionalString(value.specialisation) ?? "",
    sessionDate: optionalString(value.sessionDate) ?? "",
    sessionStartTime: optionalString(value.sessionStartTime ?? value.startTime) ?? "",
    consultationType: value.consultationType,
    roomNumber: optionalString(value.roomNumber),
    status: value.status,
    paymentStatus: value.paymentStatus,
    acceptanceStatus: optionalString(value.acceptanceStatus),
  };
}

function parseAppointments(value: unknown) {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned an invalid consultation list.");
  }
  return value.map(parseAppointment);
}

function parseChatMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned invalid chat history.");
  }
  return value.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.messageId !== "string" ||
      typeof item.appointmentId !== "string" ||
      typeof item.senderRole !== "string" ||
      typeof item.content !== "string" ||
      typeof item.sentAt !== "string"
    ) {
      throw new Error("The backend returned an incomplete chat message.");
    }
    return {
      messageId: item.messageId,
      appointmentId: item.appointmentId,
      senderRole: item.senderRole,
      senderName: optionalString(item.senderName) ?? item.senderRole,
      content: item.content,
      sentAt: item.sentAt,
    };
  });
}

function parseReview(value: unknown): PatientReview {
  if (
    !isRecord(value) ||
    typeof value.reviewId !== "string" ||
    typeof value.appointmentId !== "string" ||
    typeof value.rating !== "number" ||
    value.rating < 1 ||
    value.rating > 5 ||
    typeof value.moderationStatus !== "string" ||
    typeof value.createdAt !== "string"
  ) {
    throw new Error("The backend returned an invalid feedback record.");
  }
  return {
    reviewId: value.reviewId,
    appointmentId: value.appointmentId,
    rating: value.rating,
    comment: optionalString(value.comment),
    moderationStatus: value.moderationStatus,
    createdAt: value.createdAt,
  };
}

function formatAppointment(appointment: ConsultationAppointment, role: Role) {
  const person = role === "doctor" ? appointment.patientName : appointment.doctorName;
  const date = appointment.sessionDate
    ? new Intl.DateTimeFormat("en-LK", {
        timeZone: "Asia/Colombo",
        dateStyle: "medium",
      }).format(new Date(`${appointment.sessionDate}T12:00:00+05:30`))
    : "Date not available";
  const time = appointment.sessionStartTime
    ? appointment.sessionStartTime.slice(0, 5)
    : "";
  const queue = appointment.appointmentNumber
    ? `Queue #${appointment.appointmentNumber}`
    : appointment.bookingReference;
  return [queue, person, date, time, appointment.status.replaceAll("_", " ")]
    .filter(Boolean)
    .join(" · ");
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

function canDoctorStart(appointment: ConsultationAppointment) {
  if (
    appointment.status === "IN_CONSULTATION" ||
    appointment.status === "COMPLETED" ||
    appointment.paymentStatus !== "PAID" ||
    appointment.acceptanceStatus !== "ACCEPTED"
  ) {
    return false;
  }
  return appointment.consultationType === "ONLINE"
    ? appointment.status === "BOOKED"
    : appointment.status === "ARRIVED";
}

function nextCalendarDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

export default function ConsultationRoom({ role }: { role: Role }) {
  const [appointments, setAppointments] = useState<ConsultationAppointment[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [appointmentSearch, setAppointmentSearch] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesAppointmentId, setMessagesAppointmentId] = useState("");
  const [summary, setSummary] = useState<ConsultationSummary | null>(null);
  const [summaryAppointmentId, setSummaryAppointmentId] = useState("");
  const [summaryForm, setSummaryForm] =
    useState<SummaryForm>(EMPTY_SUMMARY_FORM);
  const [patientReview, setPatientReview] = useState<PatientReview | null>(null);
  const [reviewAppointmentId, setReviewAppointmentId] = useState("");
  const [rating, setRating] = useState("5");
  const [reviewComment, setReviewComment] = useState("");
  const [draft, setDraft] = useState("");
  const [remoteTyping, setRemoteTyping] = useState("");
  const [listLoading, setListLoading] = useState(true);
  const [roomLoading, setRoomLoading] = useState(false);
  const [action, setAction] = useState("");
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [followUpDate, setFollowUpDate] = useState("");
  const [followUpSessions, setFollowUpSessions] = useState<FollowUpSession[]>([]);
  const [followUpSessionId, setFollowUpSessionId] = useState("");
  const [followUpLoading, setFollowUpLoading] = useState(false);
  const [followUpError, setFollowUpError] = useState("");
  const [savingSummary, setSavingSummary] = useState(false);
  const [savingReview, setSavingReview] = useState(false);
  const [sending, setSending] = useState(false);
  const [listError, setListError] = useState("");
  const [roomError, setRoomError] = useState("");
  const [chatError, setChatError] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [notice, setNotice] = useState("");
  const [connection, setConnection] = useState<"connecting" | "live" | "polling">(
    "connecting"
  );
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatClientRef = useRef<Client | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const lastTypingSentAtRef = useRef(0);

  const selected = appointments.find((appointment) => appointment.appointmentId === selectedId);
  const selectedSummary = summaryAppointmentId === selectedId ? summary : null;
  const selectedReview =
    reviewAppointmentId === selectedId ? patientReview : null;
  const visibleMessages = messagesAppointmentId === selectedId ? messages : [];
  const visibleSummaryForm =
    summaryAppointmentId === selectedId ? summaryForm : EMPTY_SUMMARY_FORM;

  const refreshList = useCallback(async (requestedId?: string) => {
    const endpoint = role === "doctor" ? "doctor/appointments" : "appointments/me";
    const rows = parseAppointments(await apiRequest<unknown>(endpoint));
    setAppointments(rows);
    if (requestedId) {
      const found = rows.find((appointment) => appointment.appointmentId === requestedId);
      if (found) {
        setSelectedId(found.appointmentId);
        return;
      }
      const detailEndpoint =
        role === "doctor"
          ? `doctor/appointments/${encodeURIComponent(requestedId)}`
          : `appointments/${encodeURIComponent(requestedId)}`;
      const detail = parseAppointment(await apiRequest<unknown>(detailEndpoint));
      setAppointments((current) => [
        detail,
        ...current.filter((appointment) => appointment.appointmentId !== detail.appointmentId),
      ]);
      setSelectedId(detail.appointmentId);
      return;
    }
    setSelectedId((current) =>
      rows.some((appointment) => appointment.appointmentId === current)
        ? current
        : rows.find((appointment) => appointment.status === "IN_CONSULTATION")?.appointmentId ??
          rows.find((appointment) =>
            ["ARRIVED", "BOOKED"].includes(appointment.status)
          )?.appointmentId ??
          rows.find((appointment) => appointment.status === "COMPLETED")?.appointmentId ??
          ""
    );
    return rows;
  }, [role]);

  useEffect(() => {
    let active = true;
    const requestedId = new URLSearchParams(window.location.search).get("appointmentId") ?? "";
    const timer = window.setTimeout(() => {
      refreshList(requestedId || undefined)
        .then(() => {
          if (active) setListError("");
        })
        .catch((cause: unknown) => {
          if (active) {
            setListError(
              cause instanceof Error ? cause.message : "Unable to load consultations."
            );
          }
        })
        .finally(() => {
          if (active) setListLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [refreshList]);

  const refreshSelected = useCallback(async () => {
    if (!selectedId) return null;
    const endpoint =
      role === "doctor"
        ? `doctor/appointments/${encodeURIComponent(selectedId)}`
        : `appointments/${encodeURIComponent(selectedId)}`;
    const appointment = parseAppointment(await apiRequest<unknown>(endpoint));
    setAppointments((current) => [
      appointment,
      ...current.filter((item) => item.appointmentId !== appointment.appointmentId),
    ]);
    return appointment;
  }, [role, selectedId]);

  useEffect(() => {
    if (!followUpOpen || !selected || !followUpDate) {
      return;
    }

    let active = true;
    const query = new URLSearchParams({
      from: followUpDate,
      to: followUpDate,
      consultationType: selected.consultationType,
    });
    apiRequest<FollowUpSession[]>(`sessions?${query}`)
      .then((rows) => {
        if (!active) return;
        const now = Date.now();
        setFollowUpSessions(
          rows.filter((session) => {
            const start = new Date(
              `${session.sessionDate}T${session.startTime}+05:30`
            ).getTime();
            return (
              session.doctorName === selected.doctorName &&
              session.consultationType === selected.consultationType &&
              session.sessionDate === followUpDate &&
              session.status === "OPEN" &&
              session.doctorAvailable &&
              session.remainingAppointments > 0 &&
              Number.isFinite(start) &&
              start > now
            );
          })
        );
      })
      .catch((cause: unknown) => {
        if (active) {
          setFollowUpError(
            cause instanceof Error
              ? cause.message
              : "Unable to load sessions for the follow-up."
          );
        }
      })
      .finally(() => {
        if (active) setFollowUpLoading(false);
      });

    return () => {
      active = false;
    };
  }, [followUpDate, followUpOpen, selected]);

  const refreshMessages = useCallback(async (appointmentId: string) => {
    const next = parseChatMessages(
      await apiRequest<unknown>(
        `appointments/${encodeURIComponent(appointmentId)}/chat/messages?limit=100`
      )
    );
    setMessages(next);
    setMessagesAppointmentId(appointmentId);
    setChatError("");
  }, []);

  const refreshSummary = useCallback(async (appointment: ConsultationAppointment) => {
    if (role === "patient" && appointment.status !== "COMPLETED") {
      setSummary(null);
      setSummaryForm(EMPTY_SUMMARY_FORM);
      setSummaryAppointmentId(appointment.appointmentId);
      return;
    }
    try {
      const record = parseConsultationSummary(
        await apiRequest<unknown>(
          `appointments/${encodeURIComponent(appointment.appointmentId)}/summary`
        )
      );
      setSummary(record);
      setSummaryForm(summaryFormFrom(record));
      setSummaryAppointmentId(appointment.appointmentId);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) {
        setSummary(null);
        setSummaryForm(EMPTY_SUMMARY_FORM);
        setSummaryAppointmentId(appointment.appointmentId);
        return;
      }
      throw cause;
    }
  }, [role]);

  const refreshReview = useCallback(async (appointment: ConsultationAppointment) => {
    if (role !== "patient" || appointment.status !== "COMPLETED") {
      setPatientReview(null);
      setReviewAppointmentId(appointment.appointmentId);
      setRating("5");
      setReviewComment("");
      return;
    }
    const response = await apiRequest<unknown>("reviews/me");
    if (!Array.isArray(response)) {
      throw new Error("The backend returned invalid patient feedback.");
    }
    const matching = response.find(
      (item) => isRecord(item) && item.appointmentId === appointment.appointmentId
    );
    const review = matching ? parseReview(matching) : null;
    setPatientReview(review);
    setReviewAppointmentId(appointment.appointmentId);
    setRating(String(review?.rating ?? 5));
    setReviewComment(review?.comment ?? "");
    setReviewError("");
  }, [role]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;

    async function loadRoom() {
      setRoomLoading(true);
      setRoomError("");
      setChatError("");
      setNotice("");
      try {
        const appointment = await refreshSelected();
        if (!appointment) return;
        if (appointment.status === "IN_CONSULTATION") {
          try {
            await apiRequest<void>(
              `appointments/${encodeURIComponent(appointment.appointmentId)}/consultation/join`,
              { method: "POST" }
            );
          } catch (cause) {
            if (active && !(cause instanceof ApiError && cause.status === 404)) {
              setRoomError(
                cause instanceof Error
                  ? `The room could not record your join: ${cause.message}`
                  : "The room could not record your join."
              );
            }
          }
        }
        const results = await Promise.allSettled([
          refreshMessages(appointment.appointmentId),
          refreshSummary(appointment),
          refreshReview(appointment),
        ]);
        if (!active) return;
        const messagesResult = results[0];
        const summaryResult = results[1];
        if (messagesResult.status === "rejected") {
          setChatError(
            messagesResult.reason instanceof Error
              ? messagesResult.reason.message
              : "Unable to load chat history."
          );
        }
        if (summaryResult.status === "rejected") {
          setRoomError(
            summaryResult.reason instanceof Error
              ? summaryResult.reason.message
              : "Unable to load the clinical summary."
          );
        }
        const reviewResult = results[2];
        if (reviewResult.status === "rejected") {
          setReviewError(
            reviewResult.reason instanceof Error
              ? reviewResult.reason.message
              : "Unable to load feedback."
          );
        }
      } catch (cause) {
        if (active) {
          setRoomError(
            cause instanceof Error
              ? cause.message
              : "Unable to load this consultation."
          );
        }
      } finally {
        if (active) setRoomLoading(false);
      }
    }

    const loadTimer = window.setTimeout(() => void loadRoom(), 0);
    const statusTimer = window.setInterval(() => {
      void refreshSelected().catch((cause: unknown) => {
        if (active) {
          setRoomError(
            cause instanceof Error ? cause.message : "Unable to refresh consultation status."
          );
        }
      });
    }, 15000);

    return () => {
      active = false;
      window.clearTimeout(loadTimer);
      window.clearInterval(statusTimer);
    };
  }, [refreshMessages, refreshReview, refreshSelected, refreshSummary, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    const historyTimer = window.setInterval(() => {
      void refreshMessages(selectedId).catch((cause: unknown) => {
        if (active) {
          setChatError(cause instanceof Error ? cause.message : "Unable to refresh chat history.");
        }
      });
    }, connection === "live" ? 30000 : 10000);

    return () => {
      active = false;
      window.clearInterval(historyTimer);
    };
  }, [connection, refreshMessages, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    let client: Client | null = null;

    async function connectToChat() {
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
          throw new Error("Live chat is not configured.");
        }
        const socketUrl = new URL(config.websocketUrl);
        if (!["ws:", "wss:"].includes(socketUrl.protocol)) {
          throw new Error("The live chat connection URL is invalid.");
        }
        if (!active) return;

        const chatClient = new Client({
          brokerURL: socketUrl.toString(),
          reconnectDelay: 4000,
          heartbeatIncoming: 10000,
          heartbeatOutgoing: 10000,
          debug: () => {},
          beforeConnect: async () => {
            try {
              const ticket = await apiRequest<unknown>("auth/ws-ticket", { method: "POST" });
              if (!isRecord(ticket) || typeof ticket.ticket !== "string") {
                throw new Error("The backend returned an invalid live-chat ticket.");
              }
              chatClient.connectHeaders = {
                Authorization: `Bearer ${ticket.ticket}`,
              };
            } catch (cause) {
              if (active) setConnection("polling");
              throw cause;
            }
          },
          onConnect: () => {
            if (!active) return;
            setConnection("live");
            chatClient.subscribe(
              `/topic/appointments/${encodeURIComponent(selectedId)}/chat`,
              (frame) => {
                if (!active) return;
                try {
                  const incoming = parseChatMessages([JSON.parse(frame.body)])[0];
                  setMessages((current) =>
                    current.some((message) => message.messageId === incoming.messageId)
                      ? current
                      : [...current, incoming]
                  );
                } catch (cause) {
                  setChatError(
                    cause instanceof Error
                      ? cause.message
                      : "A live message could not be read."
                  );
                }
              }
            );
            chatClient.subscribe(
              `/topic/appointments/${encodeURIComponent(selectedId)}/typing`,
              (frame) => {
                if (!active) return;
                try {
                  const payload: unknown = JSON.parse(frame.body);
                  if (
                    isRecord(payload) &&
                    typeof payload.senderRole === "string" &&
                    typeof payload.senderName === "string" &&
                    typeof payload.typing === "boolean" &&
                    payload.senderRole !== (role === "doctor" ? "DOCTOR" : "CUSTOMER")
                  ) {
                    setRemoteTyping(payload.typing ? `${payload.senderName} is typing…` : "");
                  }
                } catch {
                  setRemoteTyping("");
                }
              }
            );
            chatClient.subscribe(
              `/topic/appointments/${encodeURIComponent(selectedId)}/status`,
              () => {
                if (!active) return;
                void refreshSelected().catch(() => {});
              }
            );
            chatClient.subscribe("/user/queue/errors", (frame) => {
              if (!active) return;
              try {
                const payload: unknown = JSON.parse(frame.body);
                if (isRecord(payload) && typeof payload.message === "string") {
                  setChatError(payload.message);
                }
              } catch {
                setChatError("A chat error could not be read.");
              }
            });
          },
          onWebSocketClose: () => {
            if (active) setConnection("polling");
          },
          onWebSocketError: () => {
            if (active) setConnection("polling");
          },
          onStompError: () => {
            if (active) setConnection("polling");
          },
        });
        client = chatClient;
        chatClientRef.current = chatClient;
        void chatClient.activate();
      } catch {
        if (active) setConnection("polling");
      }
    }

    void connectToChat();
    return () => {
      active = false;
      setRemoteTyping("");
      if (typingTimerRef.current !== null) {
        window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      if (chatClientRef.current === client) chatClientRef.current = null;
      if (client) void client.deactivate();
    };
  }, [refreshSelected, role, selectedId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const availableAppointments = useMemo(
    () =>
      appointments
        .filter((appointment) =>
          ["BOOKED", "ARRIVED", "IN_CONSULTATION", "COMPLETED"].includes(
            appointment.status
          )
        )
        .sort((a, b) => {
          const dateOrder = b.sessionDate.localeCompare(a.sessionDate);
          return dateOrder || (b.appointmentNumber ?? 0) - (a.appointmentNumber ?? 0);
        }),
    [appointments]
  );
  const matchingAppointments = useMemo(() => {
    const query = appointmentSearch.trim().toLocaleLowerCase();
    if (!query) return availableAppointments;
    return availableAppointments.filter((appointment) =>
      [
        appointment.patientName,
        appointment.doctorName,
        appointment.bookingReference,
        appointment.appointmentNumber?.toString() ?? "",
        appointment.sessionDate,
        appointment.sessionStartTime,
        appointment.status.replaceAll("_", " "),
        appointment.consultationType,
        appointment.specialisation,
      ]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query)
    );
  }, [appointmentSearch, availableAppointments]);
  const pickerAppointments = useMemo(() => {
    const selectedAppointment = availableAppointments.find(
      (appointment) => appointment.appointmentId === selectedId
    );
    if (
      selectedAppointment &&
      !matchingAppointments.some(
        (appointment) => appointment.appointmentId === selectedId
      )
    ) {
      return [selectedAppointment, ...matchingAppointments];
    }
    return matchingAppointments;
  }, [availableAppointments, matchingAppointments, selectedId]);

  async function doctorAction(
    actionName: "accept" | "start" | "complete" | "complete-and-advance" | "no-show"
  ) {
    if (!selected) return;
    setAction(actionName);
    setRoomError("");
    setNotice("");
    try {
      const endpoint =
        actionName === "complete-and-advance"
          ? `doctor/appointments/${encodeURIComponent(selected.appointmentId)}/complete-and-advance`
          : `doctor/appointments/${encodeURIComponent(selected.appointmentId)}/${actionName}`;
      const updated = await apiRequest<unknown>(endpoint, { method: "PATCH" });
      if (actionName === "complete-and-advance") {
        if (!isRecord(updated) || !isRecord(updated.completed)) {
          throw new Error("The backend returned an invalid queue-advance result.");
        }
        const completed = parseAppointment(updated.completed);
        setAppointments((current) => [
          completed,
          ...current.filter((item) => item.appointmentId !== completed.appointmentId),
        ]);
        setNotice(
          isRecord(updated.next)
            ? "Consultation completed and the next eligible patient was called."
            : updated.paymentRequired === true
              ? "Consultation completed. The next patient must complete payment before the queue can advance."
              : "Consultation completed. There are no eligible patients waiting."
        );
        const nextId =
          isRecord(updated.next) && typeof updated.next.appointmentId === "string"
            ? updated.next.appointmentId
            : undefined;
        await refreshList(nextId);
      } else {
        const nextAppointment = parseAppointment(updated);
        setAppointments((current) => [
          nextAppointment,
          ...current.filter((item) => item.appointmentId !== nextAppointment.appointmentId),
        ]);
        const labels: Record<Exclude<typeof actionName, "complete-and-advance">, string> = {
          accept: "Appointment accepted. The patient can now pay.",
          start: "Consultation started.",
          complete: "Consultation completed. You can now publish a summary.",
          "no-show": "Appointment marked as no-show.",
        };
        setNotice(labels[actionName]);
      }
    } catch (cause) {
      setRoomError(
        cause instanceof Error ? cause.message : "Unable to update this consultation."
      );
      if (cause instanceof ApiError && cause.status === 409) {
        try {
          await refreshSelected();
        } catch {
          setRoomError(cause.message);
        }
      }
    } finally {
      setAction("");
    }
  }

  async function completeWithFollowUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !followUpSessionId) {
      setFollowUpError("Choose an available follow-up session.");
      return;
    }

    setAction("follow-up");
    setFollowUpError("");
    setRoomError("");
    setNotice("");
    try {
      const result = await apiRequest<unknown>(
        `doctor/appointments/${encodeURIComponent(selected.appointmentId)}/follow-up`,
        {
          method: "PATCH",
          body: JSON.stringify({ sessionId: followUpSessionId }),
        }
      );
      if (!isRecord(result) || !isRecord(result.followUp)) {
        throw new Error("The backend returned an invalid follow-up confirmation.");
      }
      const followUp = parseAppointment(result.followUp);
      const nextId =
        isRecord(result.next) && typeof result.next.appointmentId === "string"
          ? result.next.appointmentId
          : undefined;
      setFollowUpOpen(false);
      await refreshList(nextId);
      setNotice(
        `Consultation completed and follow-up ${followUp.bookingReference} booked. ` +
          "The follow-up is a separate appointment and requires its own payment." +
          (nextId ? " The next patient has been called." : "")
      );
    } catch (cause) {
      setFollowUpError(
        cause instanceof Error
          ? cause.message
          : "Unable to complete the consultation and book a follow-up."
      );
    } finally {
      setAction("");
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || selected.status !== "IN_CONSULTATION") return;
    const content = draft.trim();
    if (!content || content.length > 1000) return;
    setSending(true);
    setChatError("");
    try {
      const message = parseChatMessages([
        await apiRequest<unknown>(
          `appointments/${encodeURIComponent(selected.appointmentId)}/chat/messages`,
          { method: "POST", body: JSON.stringify({ content }) }
        ),
      ])[0];
      setMessages((current) =>
        current.some((item) => item.messageId === message.messageId)
          ? current
          : [...current, message]
      );
      handleDraftChange("");
    } catch (cause) {
      setChatError(cause instanceof Error ? cause.message : "Unable to send your message.");
    } finally {
      setSending(false);
    }
  }

  function publishTyping(typing: boolean) {
    if (!selected || selected.status !== "IN_CONSULTATION") return;
    try {
      const client = chatClientRef.current;
      if (!client?.connected) return;
      client.publish({
        destination: `/app/appointments/${selected.appointmentId}/typing`,
        body: JSON.stringify({ typing }),
      });
    } catch {
      setRemoteTyping("");
    }
  }

  function handleDraftChange(value: string) {
    setDraft(value);
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (value.trim()) {
      if (Date.now() - lastTypingSentAtRef.current > 2000) {
        lastTypingSentAtRef.current = Date.now();
        publishTyping(true);
      }
      typingTimerRef.current = window.setTimeout(() => {
        lastTypingSentAtRef.current = 0;
        publishTyping(false);
      }, 4000);
    } else {
      lastTypingSentAtRef.current = 0;
      publishTyping(false);
    }
  }

  async function saveSummary(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || selected.status !== "COMPLETED") return;
    const diagnosis = visibleSummaryForm.diagnosis.trim();
    if (!diagnosis) {
      setRoomError("Enter a diagnosis before saving the summary.");
      return;
    }
    setSavingSummary(true);
    setRoomError("");
    setNotice("");
    const body = {
      symptoms: visibleSummaryForm.symptoms.trim() || null,
      diagnosis,
      treatmentNotes: visibleSummaryForm.treatmentNotes.trim() || null,
      prescription: visibleSummaryForm.prescription.trim() || null,
      followUpInstructions: visibleSummaryForm.followUpInstructions.trim() || null,
      followUpDate: visibleSummaryForm.followUpDate || null,
    };
    try {
      const endpoint = `appointments/${encodeURIComponent(selected.appointmentId)}/summary`;
      const saved = parseConsultationSummary(
        await apiRequest<unknown>(endpoint, {
          method: selectedSummary ? "PUT" : "POST",
          body: JSON.stringify(body),
        })
      );
      setSummary(saved);
      setSummaryForm(summaryFormFrom(saved));
      setSummaryAppointmentId(selected.appointmentId);
      setNotice("Clinical summary saved securely.");
    } catch (cause) {
      setRoomError(cause instanceof Error ? cause.message : "Unable to save the summary.");
    } finally {
      setSavingSummary(false);
    }
  }

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      role !== "patient" ||
      !selected ||
      selected.status !== "COMPLETED" ||
      selectedReview
    ) {
      return;
    }
    setSavingReview(true);
    setReviewError("");
    try {
      const review = parseReview(
        await apiRequest<unknown>(
          `appointments/${encodeURIComponent(selected.appointmentId)}/review`,
          {
            method: "POST",
            body: JSON.stringify({
              rating: Number(rating),
              comment: reviewComment.trim() || null,
            }),
          }
        )
      );
      setPatientReview(review);
      setReviewAppointmentId(selected.appointmentId);
      setNotice("Thank you. Your feedback has been submitted for review.");
    } catch (cause) {
      setReviewError(
        cause instanceof Error ? cause.message : "Unable to submit your feedback."
      );
    } finally {
      setSavingReview(false);
    }
  }

  function updateSummaryField(field: keyof SummaryForm, value: string) {
    setSummaryForm((current) => ({
      ...(summaryAppointmentId === selectedId ? current : EMPTY_SUMMARY_FORM),
      [field]: value,
    }));
  }

  const chatIsOpen = selected?.status === "IN_CONSULTATION";
  const canStart = selected && canDoctorStart(selected);

  return (
    <div className="consultation-room">
      <section className="card consultation-room__picker">
        <div className="consultation-room__picker-controls">
          <label className="consultation-room__search-label">
            Search appointments
            <input
              className="field"
              type="search"
              value={appointmentSearch}
              onChange={(event) => setAppointmentSearch(event.target.value)}
              placeholder="Patient or doctor, queue number, date, status, or reference"
              aria-describedby="consultation-appointment-search-count"
            />
          </label>
          <div className="consultation-room__picker-row">
            <label className="block text-sm font-medium">
              Select appointment
              <select
                className="field"
                value={selectedId}
                onChange={(event) => {
                  setMessages([]);
                  setMessagesAppointmentId("");
                  setSummary(null);
                  setSummaryAppointmentId("");
                  setSummaryForm(EMPTY_SUMMARY_FORM);
                  setSelectedId(event.target.value);
                  const url = new URL(window.location.href);
                  if (event.target.value) {
                    url.searchParams.set("appointmentId", event.target.value);
                  } else {
                    url.searchParams.delete("appointmentId");
                  }
                  window.history.replaceState(null, "", url);
                }}
                disabled={listLoading || availableAppointments.length === 0}
              >
                <option value="">
                  {listLoading ? "Loading appointments…" : "Choose an appointment"}
                </option>
                {pickerAppointments.map((appointment) => (
                  <option
                    key={appointment.appointmentId}
                    value={appointment.appointmentId}
                  >
                    {appointment.appointmentId === selectedId &&
                    !matchingAppointments.some(
                      (match) => match.appointmentId === selectedId
                    )
                      ? `Current selection · ${formatAppointment(appointment, role)}`
                      : formatAppointment(appointment, role)}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="secondary-button"
              type="button"
              disabled={listLoading}
              onClick={() => {
                setListLoading(true);
                void refreshList(selectedId || undefined)
                  .catch((cause: unknown) =>
                    setListError(cause instanceof Error ? cause.message : "Unable to refresh appointments.")
                  )
                  .finally(() => setListLoading(false));
              }}
            >
              Refresh appointments
            </button>
          </div>
          <p
            className="consultation-room__search-count"
            id="consultation-appointment-search-count"
            role="status"
          >
            {appointmentSearch.trim()
              ? `${matchingAppointments.length} matching ${
                  matchingAppointments.length === 1
                    ? "appointment"
                    : "appointments"
                }`
              : `${availableAppointments.length} appointments available`}
          </p>
        </div>
        {listError && <p className="mt-4 text-sm text-red-800" role="alert">{listError}</p>}
        {!listLoading && !listError && availableAppointments.length === 0 && (
          <p className="mt-4 text-sm text-slate-600">
            {role === "doctor"
              ? "There are no appointments available for consultation."
              : "Your booked consultations will appear here."}
          </p>
        )}
      </section>

      {selected && (
        <>
          <section className="card consultation-room__details">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {selected.consultationType === "ONLINE" ? "Online consultation" : "Consultation"}
                </p>
                <h2 className="mt-1 text-xl font-bold">
                  {role === "doctor" ? selected.patientName : selected.doctorName}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {[selected.specialisation, formatAppointment(selected, role)].filter(Boolean).join(" · ")}
                </p>
                {selected.roomNumber && (
                  <p className="mt-1 text-sm text-slate-600">Room {selected.roomNumber}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="workspace-status" data-status={selected.status}>
                  {selected.status.replaceAll("_", " ")}
                </span>
                <span className="workspace-status" data-status={selected.paymentStatus}>
                  Payment {selected.paymentStatus.replaceAll("_", " ")}
                </span>
              </div>
            </div>

            {role === "doctor" && (
              <div className="mt-5 flex flex-wrap gap-3">
                {["BOOKED", "ARRIVED"].includes(selected.status) &&
                  selected.acceptanceStatus === "PENDING" && (
                    <button
                      className="primary-button"
                      type="button"
                      disabled={Boolean(action)}
                      onClick={() => void doctorAction("accept")}
                    >
                      {action === "accept" ? "Accepting…" : "Accept appointment"}
                    </button>
                  )}
                {canStart && (
                  <button
                    className="primary-button"
                    type="button"
                    disabled={Boolean(action)}
                    onClick={() => void doctorAction("start")}
                  >
                    {action === "start" ? "Starting…" : "Start consultation"}
                  </button>
                )}
                {["BOOKED", "ARRIVED"].includes(selected.status) && (
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={Boolean(action)}
                    onClick={() => void doctorAction("no-show")}
                  >
                    {action === "no-show" ? "Marking…" : "Mark no-show"}
                  </button>
                )}
                {selected.status === "IN_CONSULTATION" && (
                  <>
                    <button
                      className="primary-button"
                      type="button"
                      disabled={Boolean(action)}
                      onClick={() => void doctorAction("complete-and-advance")}
                    >
                      {action === "complete-and-advance" ? "Calling next…" : "Next patient"}
                    </button>
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={Boolean(action)}
                      onClick={() => {
                        setFollowUpDate(nextCalendarDate(selected.sessionDate));
                        setFollowUpSessionId("");
                        setFollowUpSessions([]);
                        setFollowUpLoading(true);
                        setFollowUpError("");
                        setFollowUpOpen(true);
                      }}
                    >
                      Complete &amp; schedule follow-up
                    </button>
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={Boolean(action)}
                      onClick={() => void doctorAction("complete")}
                    >
                      {action === "complete" ? "Completing…" : "End consultation"}
                    </button>
                  </>
                )}
              </div>
            )}

            {selected.status !== "IN_CONSULTATION" && (
              <p className="mt-4 rounded-lg bg-blue-50 p-4 text-sm text-blue-900">
                {selected.status === "COMPLETED"
                  ? "This consultation has ended. The conversation is read-only and the clinical summary remains available."
                  : role === "patient"
                    ? "The private room unlocks after payment is recorded and your doctor starts the consultation."
                    : selected.paymentStatus !== "PAID"
                      ? "Record payment before starting this consultation."
                      : selected.acceptanceStatus !== "ACCEPTED"
                        ? "Accept the appointment before opening the consultation room."
                        : selected.consultationType === "PHYSICAL"
                          ? "Confirm the patient’s arrival before starting a physical consultation."
                          : "Start the consultation to open the private room for both participants."}
              </p>
            )}
            {roomError && <p className="mt-4 text-sm text-red-800" role="alert">{roomError}</p>}
            {notice && <p className="mt-4 text-sm text-green-800" role="status">{notice}</p>}
            {roomLoading && <p className="mt-4 text-sm text-slate-500" role="status">Loading consultation…</p>}
          </section>

          {role === "doctor" && followUpOpen && (
            <div
              className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="consultation-follow-up-title"
            >
              <form
                className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-2xl"
                onSubmit={completeWithFollowUp}
              >
                <div>
                  <h2
                    id="consultation-follow-up-title"
                    className="text-xl font-bold text-slate-900"
                  >
                    Complete and schedule follow-up
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    The current consultation will be completed and a linked
                    appointment will be booked with {selected.doctorName}.
                    The follow-up is a separate appointment and requires its
                    own payment.
                  </p>
                </div>
                <label className="block text-sm font-medium text-slate-700">
                  Follow-up date
                  <input
                    className="field"
                    type="date"
                    value={followUpDate}
                    onChange={(event) => {
                      setFollowUpDate(event.target.value);
                      setFollowUpSessionId("");
                      setFollowUpSessions([]);
                      setFollowUpLoading(true);
                      setFollowUpError("");
                    }}
                    required
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Open session
                  <select
                    className="field"
                    value={followUpSessionId}
                    onChange={(event) => setFollowUpSessionId(event.target.value)}
                    disabled={followUpLoading || followUpSessions.length === 0}
                    required
                  >
                    <option value="">
                      {followUpLoading
                        ? "Loading available sessions…"
                        : followUpSessions.length === 0
                          ? "No open sessions available for this date"
                          : "Select a session"}
                    </option>
                    {followUpSessions.map((session) => (
                      <option key={session.sessionId} value={session.sessionId}>
                        {session.startTime.slice(0, 5)} · {session.sessionDate} ·{" "}
                        {session.remainingAppointments} spots left
                      </option>
                    ))}
                  </select>
                </label>
                {followUpError && (
                  <p className="text-sm text-red-700" role="alert">
                    {followUpError}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-3">
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={Boolean(action)}
                    onClick={() => {
                      setFollowUpOpen(false);
                      setFollowUpSessions([]);
                      setFollowUpLoading(false);
                    }}
                  >
                    Keep current appointment
                  </button>
                  <button
                    className="primary-button"
                    type="submit"
                    disabled={
                      Boolean(action) ||
                      followUpLoading ||
                      !followUpSessionId
                    }
                  >
                    {action === "follow-up"
                      ? "Completing and booking…"
                      : "Complete and book follow-up"}
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="consultation-room__grid">
          <section className="card consultation-room__chat">
            <div className="consultation-panel__header consultation-panel__header--chat">
              <div>
                <h2 className="text-lg font-bold">Private conversation</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Chat is visible only to this patient and their assigned doctor.
                </p>
              </div>
              <span className="text-sm text-slate-500" role="status">
                {connection === "live"
                  ? "Live updates on"
                  : connection === "connecting"
                    ? "Connecting to live chat…"
                    : "Automatic refresh every 10 seconds"}
              </span>
            </div>
            <div
              className="flex min-h-[22rem] flex-col gap-4 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-5"
              aria-live="polite"
              aria-label="Consultation messages"
            >
              {visibleMessages.map((message) => {
                const ownRole = role === "doctor" ? "DOCTOR" : "CUSTOMER";
                const own = message.senderRole === ownRole;
                return (
                  <article
                    key={message.messageId}
                    className={`max-w-[85%] rounded-xl border p-3 ${
                      own
                        ? "self-end border-blue-200 bg-blue-50"
                        : "self-start border-slate-200 bg-white"
                    }`}
                  >
                    <p className="mb-1 text-xs font-semibold text-slate-600">
                      {message.senderName} · {formatTime(message.sentAt)}
                    </p>
                    <p className="whitespace-pre-wrap break-words text-sm text-slate-900">
                      {message.content}
                    </p>
                  </article>
                );
              })}
              {visibleMessages.length === 0 && !chatError && (
                <p className="m-auto text-center text-sm text-slate-500">
                  {chatIsOpen
                    ? `No messages yet. Say hello to your ${role === "doctor" ? "patient" : "doctor"}.`
                    : "Messages will appear when the consultation room is open."}
                </p>
              )}
              <div ref={messagesEndRef} />
            </div>
            {remoteTyping && <p className="mt-2 text-sm text-slate-500" role="status">{remoteTyping}</p>}
            {chatError && <p className="mt-3 text-sm text-red-800" role="alert">{chatError}</p>}
            <form className="mt-4 flex flex-col gap-3 sm:flex-row" onSubmit={sendMessage}>
              <label className="sr-only" htmlFor="consultation-message">Message</label>
              <textarea
                id="consultation-message"
                className="field min-h-12 flex-1"
                rows={2}
                maxLength={1000}
                value={draft}
                placeholder={
                  chatIsOpen
                    ? "Type a message…"
                    : selected.status === "COMPLETED"
                      ? "This consultation has ended (read-only)"
                      : "Waiting for your doctor to open the room…"
                }
                disabled={!chatIsOpen || sending}
                onChange={(event) => handleDraftChange(event.target.value)}
              />
              <button
                type="submit"
                className="primary-button self-end"
                disabled={!chatIsOpen || sending || !draft.trim()}
              >
                {sending ? "Sending…" : "Send message"}
              </button>
            </form>
            <p className="mt-2 text-xs text-slate-500">Messages are limited to 1,000 characters.</p>
          </section>

          <section className="card consultation-room__summary">
            <div className="consultation-panel__header consultation-panel__header--summary">
              <h2 className="text-lg font-bold">Clinical summary</h2>
              <p className="mt-1 text-sm text-slate-500">
                {role === "doctor"
                  ? "Only the assigned doctor may create or update this encrypted clinical record."
                  : "Your treating doctor’s summary is available after the consultation is completed."}
              </p>
            </div>
            {role === "doctor" ? (
              <form className="space-y-4" onSubmit={saveSummary}>
                <label className="block text-sm font-medium">Symptoms
                  <textarea className="field" rows={3} maxLength={2000} value={visibleSummaryForm.symptoms} onChange={(event) => updateSummaryField("symptoms", event.target.value)} />
                </label>
                <label className="block text-sm font-medium">Diagnosis
                  <textarea className="field" rows={3} maxLength={2000} required value={visibleSummaryForm.diagnosis} onChange={(event) => updateSummaryField("diagnosis", event.target.value)} />
                </label>
                <label className="block text-sm font-medium">Treatment notes
                  <textarea className="field" rows={3} maxLength={4000} value={visibleSummaryForm.treatmentNotes} onChange={(event) => updateSummaryField("treatmentNotes", event.target.value)} />
                </label>
                <label className="block text-sm font-medium">Prescription
                  <textarea className="field" rows={3} maxLength={4000} value={visibleSummaryForm.prescription} onChange={(event) => updateSummaryField("prescription", event.target.value)} />
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-medium">Follow-up instructions
                    <textarea className="field" rows={3} maxLength={2000} value={visibleSummaryForm.followUpInstructions} onChange={(event) => updateSummaryField("followUpInstructions", event.target.value)} />
                  </label>
                  <label className="block text-sm font-medium">Follow-up date
                    <input className="field" type="date" value={visibleSummaryForm.followUpDate} onChange={(event) => updateSummaryField("followUpDate", event.target.value)} />
                  </label>
                </div>
                {selected.status !== "COMPLETED" && (
                  <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    You can prepare a draft in this tab, but the backend only allows publishing after the consultation is completed. Drafts are not saved until then.
                  </p>
                )}
                <div className="flex flex-wrap gap-3">
                  {selectedSummary && (
                    <button type="button" className="secondary-button" onClick={() => window.print()}>
                      Print summary &amp; prescription
                    </button>
                  )}
                  <button type="submit" className="primary-button" disabled={savingSummary || selected.status !== "COMPLETED"}>
                    {savingSummary ? "Saving…" : selectedSummary ? "Update clinical summary" : "Save & publish to patient"}
                  </button>
                </div>
              </form>
            ) : role === "patient" && selected.status === "COMPLETED" ? (
              selectedSummary ? (
                <>
                  <button type="button" className="secondary-button mb-4" onClick={() => window.print()}>
                    Print summary &amp; prescription
                  </button>
                  <dl className="grid gap-4">
                    {[
                      ["Symptoms", selectedSummary.symptoms],
                      ["Diagnosis", selectedSummary.diagnosis],
                      ["Treatment notes", selectedSummary.treatmentNotes],
                      ["Prescription", selectedSummary.prescription],
                      ["Follow-up instructions", selectedSummary.followUpInstructions],
                      ["Follow-up date", selectedSummary.followUpDate],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg bg-slate-50 p-4">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
                      <dd className="mt-2 whitespace-pre-wrap text-sm text-slate-900">{value || "Not provided"}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <p className="text-sm text-slate-600">
                  {roomLoading ? "Loading your summary…" : "Your doctor has not published a summary yet."}
                </p>
              )
            ) : (
              <p className="text-sm text-slate-600">
                {selected.status === "COMPLETED"
                  ? selectedSummary
                    ? "A clinical summary is available."
                    : "No clinical summary has been published yet."
                  : "The summary can be created after the consultation is completed."}
              </p>
            )}
          </section>
          </div>
          <section className="consultation-feedback">
            <div className="consultation-panel__header consultation-panel__header--feedback">
              <h2 className="text-lg font-bold">Consultation summary and feedback</h2>
              <p>
                {selected.status === "COMPLETED"
                  ? role === "patient"
                    ? "Your consultation is complete. Review the summary and share feedback about your visit."
                    : "The patient may submit feedback after the consultation is completed."
                  : "Feedback and the final summary become available after the consultation is completed."}
              </p>
            </div>
            <div className="consultation-feedback__body">
              {role === "patient" && selected.status === "COMPLETED" ? (
                selectedReview ? (
                  <div className="rounded-lg border border-slate-200 bg-white p-4" role="status">
                    <p className="font-semibold">{selectedReview.rating} / 5 stars · {selectedReview.moderationStatus.replaceAll("_", " ")}</p>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{selectedReview.comment || "No written comment provided."}</p>
                    <p className="mt-2 text-xs text-slate-500">Submitted {formatTime(selectedReview.createdAt)}</p>
                  </div>
                ) : (
                  <form className="grid gap-4 sm:grid-cols-[minmax(160px,0.35fr)_1fr_auto] sm:items-end" onSubmit={submitReview}>
                    <label className="block text-sm font-medium">Rating
                      <select className="field" value={rating} onChange={(event) => setRating(event.target.value)}>
                        {[5, 4, 3, 2, 1].map((value) => (
                          <option key={value} value={value}>{value} / 5 stars</option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-sm font-medium">Comment (optional)
                      <textarea className="field" rows={2} maxLength={1000} value={reviewComment} onChange={(event) => setReviewComment(event.target.value)} />
                    </label>
                    <button className="primary-button" type="submit" disabled={savingReview || reviewAppointmentId !== selected.appointmentId}>
                      {savingReview ? "Submitting…" : "Submit feedback"}
                    </button>
                  </form>
                )
              ) : (
                <p className="text-sm text-slate-700">
                  {role === "doctor"
                    ? "Patient feedback is private to the patient and hospital managers."
                    : selected.status === "COMPLETED"
                      ? "Loading your feedback status…"
                      : "You can leave feedback after your consultation is completed."}
                </p>
              )}
              {reviewError && <p className="mt-3 text-sm text-red-800" role="alert">{reviewError}</p>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
