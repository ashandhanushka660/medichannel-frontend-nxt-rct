import { NextRequest, NextResponse } from "next/server";
import { rejectCrossOriginMutation } from "@/lib/request-security";
import { getBackendUrl } from "@/lib/backend-url";
import { setAuthCookie } from "@/lib/auth-cookie";

export async function POST(request: NextRequest) {
  const rejection = rejectCrossOriginMutation(request);
  if (rejection) return rejection;

  const apiUrl = getBackendUrl();

  try {
    const body = await request.json();

    const response = await fetch(
      `${apiUrl}/api/v1/auth/login`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }
    );

    const responseText = await response.text();
    const data = responseText ? JSON.parse(responseText) : {};

    if (!response.ok) {
      return NextResponse.json(
        { message: data.message || "Login failed." },
        { status: response.status }
      );
    }

    const allowedRoles = ["CUSTOMER", "DOCTOR", "MANAGER", "ADMIN"];
    if (
      typeof data.accessToken !== "string" ||
      data.accessToken.length === 0 ||
      data.tokenType !== "Bearer" ||
      !Number.isSafeInteger(data.expiresIn) ||
      data.expiresIn <= 0 ||
      typeof data.userId !== "string" ||
      typeof data.email !== "string" ||
      !allowedRoles.includes(data.role)
    ) {
      return NextResponse.json(
        { message: "The backend returned an unexpected login response." },
        { status: 502 }
      );
    }

    // Brief requirement: the JWT is stored in an HTTP-only, Secure cookie set
    // by this Next.js route handler. The response body never contains it.
    const result = NextResponse.json(
      {
        user: {
          id: data.userId,
          email: data.email,
          role: data.role,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
    setAuthCookie(result, data.accessToken, data.expiresIn);
    return result;
  } catch {
    return NextResponse.json(
      { message: "Unable to connect to the login service." },
      { status: 502 }
    );
  }
}
