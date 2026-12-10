/**
 * Non-sensitive session hint shared by the BFF and the browser.
 *
 * The authentication token itself lives only in an HttpOnly cookie. This
 * companion cookie contains the value "1" so the public shell can avoid
 * probing `/api/auth/me` when no session can possibly exist. It carries no
 * credential and is safe for JavaScript to read.
 */
export const SESSION_HINT_COOKIE_NAME = "medichannel_session_hint";

export function hasSessionHint(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split(";")
    .some(
      (entry) =>
        entry.trim() === `${SESSION_HINT_COOKIE_NAME}=1`
    );
}
