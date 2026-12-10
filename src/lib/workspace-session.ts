export type WorkspaceRole = "patient" | "doctor" | "manager" | "admin";

const ROLE_MAP = {
  CUSTOMER: "patient",
  DOCTOR: "doctor",
  MANAGER: "manager",
  ADMIN: "admin",
} as const satisfies Record<string, WorkspaceRole>;

const ROLE_DESTINATIONS: Record<WorkspaceRole, string> = {
  patient: "/appointments",
  doctor: "/doctor/dashboard",
  manager: "/manager/dashboard",
  admin: "/admin/dashboard",
};

export type WorkspaceSessionOutcome =
  | { status: "authenticated"; role: WorkspaceRole; email?: string }
  | { status: "redirect"; destination: string }
  | { status: "error"; message: string };

/**
 * Verifies the HttpOnly session cookie against `/api/auth/me` before rendering
 * a protected Next.js workspace. JavaScript never sees the JWT; a missing
 * session hint or a rejected cookie redirects to `/login`.
 */
export async function verifyWorkspaceSession(options: {
  expectedRole: WorkspaceRole;
  sessionHint?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<WorkspaceSessionOutcome> {
  const { expectedRole, sessionHint = true, fetchImpl = fetch } = options;

  if (!sessionHint) {
    return { status: "redirect", destination: "/login" };
  }

  try {
    const response = await fetchImpl("/api/auth/me", {
      cache: "no-store",
      credentials: "same-origin",
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) {
        return { status: "redirect", destination: "/login" };
      }
      return {
        status: "error",
        message:
          typeof data?.message === "string" && data.message
            ? data.message
            : "Unable to verify your session.",
      };
    }

    const resolvedRole = ROLE_MAP[data?.user?.role as keyof typeof ROLE_MAP];
    if (!resolvedRole) {
      return {
        status: "error",
        message: "The session has an unsupported role.",
      };
    }

    if (resolvedRole !== expectedRole) {
      return {
        status: "redirect",
        destination: ROLE_DESTINATIONS[resolvedRole],
      };
    }

    return {
      status: "authenticated",
      role: resolvedRole,
      email:
        typeof data?.user?.email === "string" ? data.user.email : undefined,
    };
  } catch (error: unknown) {
    return {
      status: "error",
      message:
        error instanceof Error ? error.message : "Unable to verify your session.",
    };
  }
}
