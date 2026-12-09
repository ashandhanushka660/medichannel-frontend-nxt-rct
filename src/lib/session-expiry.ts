export function sessionExpiredLoginUrl() {
  const returnTo = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  const query = new URLSearchParams({
    reason: "session-expired",
    returnTo,
  });
  return `/login?${query.toString()}`;
}

export function safeReturnPath(value: string | null, origin: string) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}
