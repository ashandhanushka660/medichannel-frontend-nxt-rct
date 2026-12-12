"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { ApiError, apiRequest } from "@/lib/api";
import {
  connectStompSubscriptions,
  type StompPublisher,
} from "@/lib/stomp-client";
import type { IMessage } from "@stomp/stompjs";

type ChatMessage = {
  messageId: string;
  appointmentId: string;
  senderRole: string;
  senderName: string;
  content: string;
  sentAt: string;
};

type ViewerRole = "CUSTOMER" | "DOCTOR";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseMessage(message: IMessage): unknown {
  try {
    return JSON.parse(message.body);
  } catch {
    return null;
  }
}

function isChatMessage(value: unknown): value is ChatMessage {
  return (
    isRecord(value) &&
    typeof value.messageId === "string" &&
    typeof value.appointmentId === "string" &&
    typeof value.senderRole === "string" &&
    typeof value.senderName === "string" &&
    typeof value.content === "string" &&
    typeof value.sentAt === "string"
  );
}

function mergeMessages(
  current: ChatMessage[],
  incoming: ChatMessage[]
): ChatMessage[] {
  const messages = new Map(current.map((message) => [message.messageId, message]));
  for (const message of incoming) messages.set(message.messageId, message);
  return Array.from(messages.values()).sort(
    (left, right) => Date.parse(left.sentAt) - Date.parse(right.sentAt)
  );
}

function requestErrorMessage(cause: unknown) {
  if (cause instanceof ApiError) {
    return `${cause.message} (HTTP ${cause.status})`;
  }
  return cause instanceof Error
    ? cause.message
    : "Unable to load consultation messages.";
}

export default function ConsultationChat({
  appointmentId,
  status,
  viewerRole,
  variant = "standard",
}: {
  appointmentId: string;
  status: string;
  viewerRole: ViewerRole;
  variant?: "standard" | "room";
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [connectionState, setConnectionState] = useState<
    "connected" | "offline" | null
  >(null);
  const [remoteTyping, setRemoteTyping] = useState("");
  const active = status === "IN_CONSULTATION";
  const roomVariant = variant === "room";
  const publisherRef = useRef<StompPublisher | null>(null);
  const connectedRef = useRef(false);
  const typingSentRef = useRef(false);
  const typingTimerRef = useRef<number | undefined>(undefined);
  const remoteTypingTimerRef = useRef<number | undefined>(undefined);

  const fetchMessages = useCallback(
    () =>
      apiRequest<ChatMessage[]>(
        `appointments/${appointmentId}/chat/messages?limit=100`
      ),
    [appointmentId]
  );

  useEffect(() => {
    let mounted = true;
    let pollTimer: number | undefined;
    let disconnect: (() => void) | undefined;
    connectedRef.current = false;
    publisherRef.current = null;

    async function refresh() {
      try {
        const rows = await fetchMessages();
        if (mounted) {
          setMessages((current) =>
            mergeMessages(current, Array.isArray(rows) ? rows : [])
          );
          setError("");
        }
      } catch (cause: unknown) {
        if (mounted) setError(requestErrorMessage(cause));
      } finally {
        if (mounted) setLoading(false);
      }
    }

    async function openConversation() {
      if (active) {
        await apiRequest(
          `appointments/${appointmentId}/consultation/join`,
          { method: "POST" }
        );
      }
      if (!mounted) return;
      await refresh();
      if (!active || !mounted) return;

      disconnect = connectStompSubscriptions(
        [
          {
            destination: `/topic/appointments/${appointmentId}/chat`,
            onMessage: (message) => {
              const payload = parseMessage(message);
              if (mounted && isChatMessage(payload)) {
                setMessages((current) => mergeMessages(current, [payload]));
              }
            },
          },
          {
            destination: `/topic/appointments/${appointmentId}/typing`,
            onMessage: (message) => {
              const payload = parseMessage(message);
              if (
                !mounted ||
                !isRecord(payload) ||
                typeof payload.senderRole !== "string" ||
                typeof payload.senderName !== "string" ||
                typeof payload.typing !== "boolean" ||
                payload.senderRole === viewerRole
              ) {
                return;
              }
              setRemoteTyping(
                payload.typing ? `${payload.senderName} is typing…` : ""
              );
              if (remoteTypingTimerRef.current !== undefined) {
                window.clearTimeout(remoteTypingTimerRef.current);
              }
              if (payload.typing) {
                remoteTypingTimerRef.current = window.setTimeout(
                  () => setRemoteTyping(""),
                  4000
                );
              }
            },
          },
          {
            destination: "/user/queue/errors",
            onMessage: (message) => {
              const payload = parseMessage(message);
              if (
                mounted &&
                isRecord(payload) &&
                typeof payload.message === "string"
              ) {
                setError(payload.message);
              }
            },
          },
        ],
        (live) => {
          if (!mounted) return;
          connectedRef.current = live;
          setConnectionState(live ? "connected" : "offline");
          if (!live) publisherRef.current = null;
        },
        (publisher) => {
          if (mounted) publisherRef.current = publisher;
        }
      );
      pollTimer = window.setInterval(() => {
        if (!connectedRef.current) void refresh();
      }, 4000);
    }

    openConversation().catch((cause: unknown) => {
      if (mounted) {
        setError(requestErrorMessage(cause));
        setLoading(false);
        setConnectionState("offline");
      }
    });

    return () => {
      mounted = false;
      connectedRef.current = false;
      publisherRef.current = null;
      if (pollTimer !== undefined) window.clearInterval(pollTimer);
      if (typingTimerRef.current !== undefined) {
        window.clearTimeout(typingTimerRef.current);
      }
      if (remoteTypingTimerRef.current !== undefined) {
        window.clearTimeout(remoteTypingTimerRef.current);
      }
      disconnect?.();
    };
  }, [active, appointmentId, fetchMessages, viewerRole]);

  function publishTyping(typing: boolean) {
    const publisher = publisherRef.current;
    const sent =
      publisher?.(`/app/appointments/${appointmentId}/typing`, { typing }) ??
      false;
    typingSentRef.current = typing && sent;
  }

  function handleContentChange(
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) {
    const nextContent = event.target.value;
    setContent(nextContent);

    if (nextContent.trim() && publisherRef.current && !typingSentRef.current) {
      publishTyping(true);
    } else if (!nextContent.trim() && typingSentRef.current) {
      publishTyping(false);
    }

    if (typingTimerRef.current !== undefined) {
      window.clearTimeout(typingTimerRef.current);
    }
    if (nextContent.trim() && typingSentRef.current) {
      typingTimerRef.current = window.setTimeout(
        () => publishTyping(false),
        4000
      );
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = content.trim();
    if (!active || !message) return;

    setSending(true);
    setError("");
    try {
      const publisher = publisherRef.current;
      const sentLive =
        publisher?.(`/app/appointments/${appointmentId}/chat`, {
          content: message,
        }) ?? false;
      if (!sentLive) {
        const saved = await apiRequest<ChatMessage>(
          `appointments/${appointmentId}/chat/messages`,
          {
            method: "POST",
            body: JSON.stringify({ content: message }),
          }
        );
        setMessages((current) => mergeMessages(current, [saved]));
      }
      publishTyping(false);
      setContent("");
    } catch (cause: unknown) {
      setError(requestErrorMessage(cause));
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      className={
        roomVariant ? "consultation-room__chat card" : "card space-y-4"
      }
      aria-label={roomVariant ? "Private chat" : "Consultation chat"}
    >
      <div
        className={
          roomVariant
            ? "consultation-panel__header consultation-panel__header--chat"
            : ""
        }
      >
        {roomVariant ? (
          <>
            <h2>Private chat</h2>
            {active && (
              <p className="consultation-room__connection" role="status">
                {connectionState === "connected"
                  ? "Live updates connected"
                  : connectionState === "offline"
                    ? "Live updates unavailable; messages refresh automatically."
                    : "Connecting to live updates…"}
              </p>
            )}
          </>
        ) : (
          <>
            <h3 className="font-bold">Consultation conversation</h3>
            <p className="mt-1 text-sm text-slate-500">
              {active
                ? "Only the patient and assigned doctor can access these messages."
                : "This completed consultation transcript is read-only."}
            </p>
            {active && (
              <p className="mt-1 text-xs text-slate-500" role="status">
                {connectionState === "connected"
                  ? "Live updates connected"
                  : connectionState === "offline"
                    ? "Live updates unavailable; messages refresh automatically."
                    : "Connecting to live updates…"}
              </p>
            )}
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <div
        className={
          roomVariant
            ? "consultation-room__messages space-y-3 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3"
            : "max-h-80 space-y-3 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3"
        }
        aria-live="polite"
      >
        {loading ? (
          <p className="text-sm text-slate-500">Loading messages…</p>
        ) : messages.length === 0 ? (
          <p className="text-sm text-slate-500">No messages yet.</p>
        ) : (
          messages.map((message) => (
            <article
              className={`rounded-lg p-3 shadow-sm ${
                message.senderRole === viewerRole ? "msg--own" : "msg--other"
              }`}
              key={message.messageId}
            >
              <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-500">
                <strong className="text-slate-700">{message.senderName}</strong>
                <time dateTime={message.sentAt}>
                  {new Date(message.sentAt).toLocaleString()}
                </time>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
                {message.content}
              </p>
            </article>
          ))
        )}
      </div>
      {remoteTyping && (
        <p
          className={
            roomVariant
              ? "consultation-room__typing text-xs text-slate-500"
              : "text-xs text-slate-500"
          }
          role="status"
        >
          {remoteTyping}
        </p>
      )}
      {active ? (
        <form
          onSubmit={sendMessage}
          className={
            roomVariant
              ? "consultation-room__composer"
              : "grid gap-3"
          }
        >
          <label className="text-sm font-medium">
            {roomVariant ? "Message (max 1000 characters)" : "Message"}
            {roomVariant ? (
              <input
                className="field mt-1"
                type="text"
                maxLength={1000}
                value={content}
                onChange={handleContentChange}
                placeholder="Type a message…"
                required
              />
            ) : (
              <textarea
                className="field mt-1 min-h-20"
                maxLength={1000}
                value={content}
                onChange={handleContentChange}
                required
              />
            )}
          </label>
          <button
            className={
              roomVariant
                ? "consultation-room__send primary-button"
                : "primary-button w-fit"
            }
            type="submit"
            disabled={sending || !content.trim()}
          >
            {sending ? "Sending…" : "Send message"}
          </button>
          {roomVariant && (
            <p className="consultation-room__chat-note">
              The doctor can complete the consultation at any time.
            </p>
          )}
        </form>
      ) : (
        <p
          className={
            roomVariant
              ? "consultation-room__readonly text-xs text-slate-500"
              : "text-xs text-slate-500"
          }
        >
          Messages are retained with the consultation record and cannot be changed.
        </p>
      )}
    </section>
  );
}
