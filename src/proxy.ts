import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

const configuredApiUrl =
  process.env.API_URL?.trim() || "https://medichannel-backend.onrender.com";
const backendUrl = new URL(configuredApiUrl);
const backendOrigin = backendUrl.origin;
const backendSocketOrigin = `${backendUrl.protocol === "https:" ? "wss:" : "ws:"}//${backendUrl.host}`;

export function proxy(request: NextRequest) {
  const requestHost = request.headers.get("host") ?? "";
  if (
    process.env.NODE_ENV === "development" &&
    /^127\.0\.0\.1(?::\d+)?$/i.test(requestHost)
  ) {
    const url = request.nextUrl.clone();
    url.hostname = "localhost";
    const location = url.toString().replace(/[&"'<>]/g, (character) => {
      switch (character) {
        case "&":
          return "&amp;";
        case '"':
          return "&quot;";
        case "'":
          return "&#39;";
        case "<":
          return "&lt;";
        case ">":
          return "&gt;";
        default:
          return character;
      }
    });
    return new Response(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${location}"><title>Opening MediChannel</title></head><body><p>Opening MediChannel on <a href="${location}">localhost</a>…</p></body></html>`,
      {
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "text/html; charset=utf-8",
        },
      }
    );
  }

  const nonce = Buffer.from(randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  const devConnectOrigins = isDev
    ? " ws://localhost:8080 http://localhost:8080"
    : "";
  const devScriptSources = isDev ? " 'unsafe-eval'" : "";
  const contentSecurityPolicy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${devScriptSources}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob:",
    `connect-src 'self' ${backendOrigin} ${backendSocketOrigin}${devConnectOrigins}`,
    "media-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", contentSecurityPolicy);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("Content-Security-Policy", contentSecurityPolicy);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
