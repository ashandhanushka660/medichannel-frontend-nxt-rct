export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly errorCode?: string,
    readonly referenceId?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Keep the fetch wrapper simple; components render their own loading states. */
async function trackRequest<T>(task: () => Promise<T>): Promise<T> {
  return task();
}

function redirectToLoginAfterUnauthorized() {
  if (typeof window === "undefined" || window.location.pathname === "/login") {
    return;
  }

  const returnTo = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  window.location.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`);
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const requestHeaders = new Headers(options.headers ?? {});

  if (
    !(options.body instanceof FormData) &&
    !(options.body instanceof URLSearchParams) &&
    !requestHeaders.has("Content-Type")
  ) {
    requestHeaders.set("Content-Type", "application/json");
  }

  const signal =
    options.signal ??
    (typeof AbortSignal !== "undefined" &&
    typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(25_000)
      : undefined);

  // The HttpOnly session cookie is sent automatically by the browser and
  // attached to the backend request by the BFF route handler.
  const response = await trackRequest(() =>
    fetch(`/api/backend/${endpoint.replace(/^\/+/, "")}`, {
      ...options,
      credentials: "same-origin",
      headers: requestHeaders,
      cache: "no-store",
      signal,
    })
  );

  if (!response.ok) {
    if (response.status === 401) {
      redirectToLoginAfterUnauthorized();
    }

    const text = await response.text();

    if (!text) {
      throw new ApiError(`Request failed: ${response.status}`, response.status);
    }

    let message = text;
    let errorCode: string | undefined;
    let referenceId: string | undefined;
    try {
      const parsed = JSON.parse(text) as {
        message?: unknown;
        errorCode?: unknown;
        referenceId?: unknown;
      };
      if (typeof parsed.message === "string" && parsed.message) {
        message = parsed.message;
      }
      if (typeof parsed.errorCode === "string") {
        errorCode = parsed.errorCode;
      }
      if (typeof parsed.referenceId === "string") {
        referenceId = parsed.referenceId;
      }
    } catch {
      // Preserve a non-JSON backend response as-is.
    }
    throw new ApiError(message, response.status, errorCode, referenceId);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();

  if (!text) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    return JSON.parse(text) as T;
  }

  return text as unknown as T;
}
