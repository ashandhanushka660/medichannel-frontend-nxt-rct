"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, apiRequest } from "@/lib/api";

type ChatMessage = {
  messageId: string;
  appointmentId: string;
  senderRole: string;
  senderName: string;
  content: string;
  sentAt: string;
};

function requestErrorMessage(cause: unknown) {
  if (cause instanceof ApiError) {
    return `${cause.message} (HTTP ${cause.status})`;
  }
  return cause instanceof Error ? cause.message : "Unable to load consultation messages.";
}

export default function ConsultationChat({
  appointmentId,
  status,
}: {
  appointmentId: string;
  status: string;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const active = status === "IN_CONSULTATION";

  const fetchMessages = useCallback(
    () =>
      apiRequest<ChatMessage[]>(
        `appointments/${appointmentId}/chat/messages?limit=100`
      ),
    [appointmentId]
  );

  useEffect(() => {
    let mounted = true;
    let timer: number | undefined;
    const refresh = () => {
      fetchMessages()
        .then((rows) => {
          if (mounted) {
            setMessages(Array.isArray(rows) ? rows : []);
            setError("");
          }
        })
        .catch((cause: unknown) => {
          if (mounted) setError(requestErrorMessage(cause));
        })
        .finally(() => {
          if (mounted) setLoading(false);
        });
    };

    async function openConversation() {
      if (active) {
        await apiRequest(
          `appointments/${appointmentId}/consultation/join`,
          { method: "POST" }
        );
      }
      refresh();
      if (active) timer = window.setInterval(refresh, 4000);
    }

    openConversation().catch((cause: unknown) => {
      if (mounted) {
        setError(requestErrorMessage(cause));
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [active, appointmentId, fetchMessages]);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = content.trim();
    if (!active || !message) return;

    setSending(true);
    setError("");
    try {
      await apiRequest<ChatMessage>(
        `appointments/${appointmentId}/chat/messages`,
        {
          method: "POST",
          body: JSON.stringify({ content: message }),
        }
      );
      setContent("");
      setMessages(await fetchMessages());
    } catch (cause) {
      setError(requestErrorMessage(cause));
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card space-y-4" aria-label="Consultation chat">
      <div>
        <h3 className="font-bold">Consultation conversation</h3>
        <p className="mt-1 text-sm text-slate-500">
          {active
            ? "Only the patient and assigned doctor can access these messages."
            : "This completed consultation transcript is read-only."}
        </p>
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <div
        className="max-h-80 space-y-3 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3"
        aria-live="polite"
      >
        {loading ? (
          <p className="text-sm text-slate-500">Loading messages…</p>
        ) : messages.length === 0 ? (
          <p className="text-sm text-slate-500">No messages yet.</p>
        ) : (
          messages.map((message) => (
            <article
              className="rounded-lg bg-white p-3 shadow-sm"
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
      {active ? (
        <form onSubmit={sendMessage} className="grid gap-3">
          <label className="text-sm font-medium">
            Message
            <textarea
              className="field mt-1 min-h-20"
              maxLength={1000}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              required
            />
          </label>
          <button
            className="primary-button w-fit"
            type="submit"
            disabled={sending || !content.trim()}
          >
            {sending ? "Sending…" : "Send message"}
          </button>
        </form>
      ) : (
        <p className="text-xs text-slate-500">
          Messages are retained with the consultation record and cannot be changed.
        </p>
      )}
    </section>
  );
}
