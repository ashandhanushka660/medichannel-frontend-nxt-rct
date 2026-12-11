"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { hasSessionHint } from "@/lib/session-cookie";

type SessionUser = {
  role: "CUSTOMER" | "DOCTOR" | "MANAGER" | "ADMIN";
};

const dashboardByRole: Record<SessionUser["role"], string> = {
  CUSTOMER: "/appointments",
  DOCTOR: "/doctor/dashboard",
  MANAGER: "/manager/dashboard",
  ADMIN: "/admin/dashboard",
};

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [sessionError, setSessionError] = useState("");

  useEffect(() => {
    let active = true;

    // The companion hint cookie is set only after sign-in. Without it there is
    // nothing to restore, so skip the probe instead of provoking a guaranteed
    // 401 (and a console error) on every public page.
    if (!hasSessionHint()) {
      return () => {
        active = false;
      };
    }

    fetch("/api/auth/me", {
      cache: "no-store",
      credentials: "same-origin",
    })
      .then(async (response) => {
        if (response.status === 401) {
          return;
        }
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.message || "Unable to restore your session.");
        }
        const role = data.user?.role as SessionUser["role"] | undefined;
        if (!role || !(role in dashboardByRole)) {
          throw new Error("The session has an unsupported role.");
        }
        if (active) setUser({ role });
      })
      .catch((cause: unknown) => {
        if (active) {
          setSessionError(
            cause instanceof Error ? cause.message : "Unable to restore your session."
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function logout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSessionError("");
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message || "Unable to log out.");
      }
      setUser(null);
      router.refresh();
    } catch (cause) {
      setSessionError(
        cause instanceof Error ? cause.message : "Unable to log out."
      );
    }
  }

  return (
    <header className="site-header">
      <div className="site-header__top">
        <Link href="/" className="site-brand" aria-label="MediChannel home">
          <span className="site-brand__mark" aria-hidden="true">✚</span>
          <span>MediChannel</span>
        </Link>

        <div className="site-header__actions">
          {user ? (
            <>
              <Link className="site-header__login" href={dashboardByRole[user.role]}>
                Dashboard
              </Link>
              <form onSubmit={logout}>
                <button className="site-header__register" type="submit">Log out</button>
              </form>
            </>
          ) : (
            <>
              <Link className="site-header__login" href="/login">Log in</Link>
              <Link className="site-header__register" href="/register">Register</Link>
            </>
          )}
        </div>
      </div>
      <nav className="site-nav" aria-label="Pages">
        <Link href="/doctors" aria-current={pathname === "/doctors" ? "page" : undefined}>
          Hospital doctors
        </Link>
        <Link href="/notices" aria-current={pathname === "/notices" ? "page" : undefined}>
          Notices
        </Link>
      </nav>
      {sessionError && <p className="site-header__error" role="alert">{sessionError}</p>}
    </header>
  );
}
