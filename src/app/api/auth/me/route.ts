import { NextRequest, NextResponse } from "next/server";
import { clearAuthCookie, readAuthToken } from "@/lib/auth-cookie";
import { getBackendUrl } from "@/lib/backend-url";

type CurrentUser = {
  userId: string;
  email: string;
  role: "CUSTOMER" | "DOCTOR" | "MANAGER" | "ADMIN";
};

const roles = new Set(["CUSTOMER", "DOCTOR", "MANAGER", "ADMIN"]);

function tokenExpiry(token: string) {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const claims: unknown = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    );
    if (
      isRecord(claims) &&
      typeof claims.exp === "number" &&
      Number.isFinite(claims.exp)
    ) {
      return claims.exp * 1000;
    }
  } catch {
    return null;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(request: NextRequest) {
  const incomingAuth = request.headers.get("authorization");
  const bearer = (incomingAuth && incomingAuth.startsWith("Bearer "))
    ? incomingAuth.substring(7).trim()
    : null;
  const isTabRequest = request.headers.get("x-medichannel-tab") === "1";

  // A pasted URL has no tab token. Even if a cookie from another context is
  // present, the public shell must never restore that session.
  const token = bearer || (isTabRequest ? null : readAuthToken(request));
  if (!token) {
    const result = NextResponse.json(
      { message: "Authentication required." },
      { status: 401 }
    );
    clearAuthCookie(result);
    return result;
  }

  const apiUrl = getBackendUrl();

  try {
    const response = await fetch(
      `${apiUrl}/api/v1/auth/me`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }
    );
    const text = await response.text();
    const data = text ? JSON.parse(text) : {};

    if (!response.ok) {
      const result = NextResponse.json(
        { message: data.message || "Unable to restore the session." },
        { status: response.status }
      );
      if (response.status === 401) {
        clearAuthCookie(result);
      }
      return result;
    }

    if (
      typeof data.userId !== "string" ||
      typeof data.email !== "string" ||
      !roles.has(data.role)
    ) {
      return NextResponse.json(
        { message: "The backend returned an unexpected session response." },
        { status: 502 }
      );
    }

    const user: CurrentUser = {
      userId: data.userId,
      email: data.email,
      role: data.role,
    };
    return NextResponse.json(
      { user, expiresAt: tokenExpiry(token) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { message: "Unable to connect to the session service." },
      { status: 502 }
    );
  }
}
