import { Client, type IMessage } from "@stomp/stompjs";
import { apiRequest } from "@/lib/api";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export type StompSubscriptionSpec = {
  destination: string;
  onMessage: (message: IMessage) => void;
};

export type StompPublisher = (
  destination: string,
  payload: unknown
) => boolean;

/**
 * Connects to the backend STOMP broker using a short-lived ws-ticket and
 * registers the requested subscriptions. Calls `onConnectionChange` when live
 * state changes, exposes a publisher when connected, and returns a cleanup
 * function.
 */
export function connectStompSubscriptions(
  subscriptions: StompSubscriptionSpec[],
  onConnectionChange?: (live: boolean) => void,
  onPublisherChange?: (publish: StompPublisher | null) => void
): () => void {
  let active = true;
  let client: Client | null = null;

  function setOffline() {
    if (!active) return;
    onConnectionChange?.(false);
    onPublisherChange?.(null);
  }

  async function start() {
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
        setOffline();
        return;
      }

      const socketUrl = new URL(config.websocketUrl);
      if (!["ws:", "wss:"].includes(socketUrl.protocol) || !active) {
        setOffline();
        return;
      }

      const stomp = new Client({
        brokerURL: socketUrl.toString(),
        reconnectDelay: 5000,
        heartbeatIncoming: 10000,
        heartbeatOutgoing: 10000,
        debug: () => {},
        beforeConnect: async () => {
          const ticket = await apiRequest<unknown>("auth/ws-ticket", {
            method: "POST",
          });
          if (!isRecord(ticket) || typeof ticket.ticket !== "string") {
            throw new Error("Invalid WebSocket ticket.");
          }
          stomp.connectHeaders = {
            Authorization: `Bearer ${ticket.ticket}`,
          };
        },
        onConnect: () => {
          if (!active) return;
          onConnectionChange?.(true);
          onPublisherChange?.((destination, payload) => {
            if (!stomp.connected) return false;
            stomp.publish({
              destination,
              body: JSON.stringify(payload),
            });
            return true;
          });
          for (const sub of subscriptions) {
            stomp.subscribe(sub.destination, sub.onMessage);
          }
        },
        onWebSocketClose: setOffline,
        onWebSocketError: setOffline,
        onStompError: setOffline,
      });
      client = stomp;
      void stomp.activate();
    } catch {
      setOffline();
    }
  }

  void start();

  return () => {
    active = false;
    onPublisherChange?.(null);
    if (client) void client.deactivate();
  };
}
