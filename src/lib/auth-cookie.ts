import type { NextRequest, NextResponse } from "next/server";
import { SESSION_HINT_COOKIE_NAME } from "./session-cookie";

const isProduction = process.env.NODE_ENV === "production";

/**
 * Brief requirement: the JWT is stored in an HTTP-only, Secure cookie set by
 * a Next.js route handler. In production the `__Host-` prefix also requires
 * Secure, Path=/ and no Domain attribute.
 */
export const AUTH_COOKIE_NAME = isProduction
  ? "__Host-medichannel_token"
  : "medichannel_token";

const LEGACY_COOKIE_NAME = "medichannel_token";

export { SESSION_HINT_COOKIE_NAME };

const authCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax" as const,
  path: "/",
  priority: "high" as const,
};

/** Store a freshly issued backend JWT. The value never reaches JavaScript. */
export function setAuthCookie(
  response: NextResponse,
  token: string,
  maxAgeSeconds: number
) {
  const maxAge = Math.max(1, Math.floor(maxAgeSeconds));

  response.cookies.set(AUTH_COOKIE_NAME, token, {
    ...authCookieOptions,
    maxAge,
  });

  // JavaScript-readable hint only; it contains no part of the token.
  response.cookies.set(SESSION_HINT_COOKIE_NAME, "1", {
    ...authCookieOptions,
    httpOnly: false,
    maxAge,
  });
}

export function readAuthToken(request: NextRequest): string | undefined {
  return request.cookies.get(AUTH_COOKIE_NAME)?.value;
}

export function clearAuthCookie(response: NextResponse) {
  response.cookies.set(AUTH_COOKIE_NAME, "", {
    ...authCookieOptions,
    maxAge: 0,
  });

  response.cookies.set(SESSION_HINT_COOKIE_NAME, "", {
    ...authCookieOptions,
    httpOnly: false,
    maxAge: 0,
  });

  if (AUTH_COOKIE_NAME !== LEGACY_COOKIE_NAME) {
    response.cookies.set(LEGACY_COOKIE_NAME, "", {
      ...authCookieOptions,
      maxAge: 0,
    });
  }
}
