"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Footer from "@/components/common/footer";
import NotificationsBell from "@/components/common/notifications-bell";
import { sessionExpiredLoginUrl } from "@/lib/session-expiry";

type Item = { label: string; href: string };
type Role = "patient" | "doctor" | "manager" | "admin";

const navigation: Record<Role, Item[]> = {
  patient: [
    { label: "Find doctors", href: "/doctors" },
    { label: "My appointments", href: "/appointments" },
    { label: "My profile", href: "/profile" },
    { label: "Consultation", href: "/consultation" },
  ],
  doctor: [
    { label: "Sessions and appointments", href: "/doctor/dashboard" },
    { label: "Consultation window", href: "/doctor/consultation" },
  ],
  manager: [
    { label: "Dashboard", href: "/manager/dashboard" },
    { label: "Doctors", href: "/manager/doctors" },
    { label: "Rooms", href: "/manager/rooms" },
    { label: "Sessions", href: "/manager/sessions" },
    { label: "Reception", href: "/manager/reception" },
    { label: "Reports", href: "/manager/reports" },
    { label: "Notices", href: "/manager/notices" },
    { label: "Feedback", href: "/manager/feedback" },
  ],
  admin: [
    { label: "Dashboard", href: "/admin/dashboard" },
    { label: "Staff accounts", href: "/admin/users" },
    { label: "Audit logs", href: "/admin/audit-logs" },
  ],
};

const doctorSidebar = [
  {
    label: "Patient List",
    href: "/doctor/dashboard#patient-list",
    activePaths: ["/doctor/dashboard", "/doctor/sessions"],
  },
  {
    label: "Past consultations",
    href: "/doctor/past-consultations",
    activePaths: ["/doctor/past-consultations"],
  },
  {
    label: "Notes",
    href: "/doctor/notes",
    activePaths: ["/doctor/notes"],
  },
  {
    label: "Consultation window",
    href: "/doctor/consultation",
    activePaths: ["/doctor/consultation"],
    badge: "Live Chat",
  },
];

const roleLabels: Record<Role, string> = {
  patient: "Patient portal",
  doctor: "Doctor console",
  manager: "Hospital operations",
  admin: "System administration",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export default function Workspace({
  role,
  title,
  description,
  children,
}: {
  role: Role;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [sessionRole, setSessionRole] = useState<Role | null>(null);
  const [sessionEmail, setSessionEmail] = useState("");
  const [sessionError, setSessionError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          if (response.status === 401) {
            router.replace(sessionExpiredLoginUrl());
            return;
          }
          throw new Error(data.message || "Unable to verify your session.");
        }

        const roleMap: Record<string, Role> = {
          CUSTOMER: "patient",
          DOCTOR: "doctor",
          MANAGER: "manager",
          ADMIN: "admin",
        };
        const user = isRecord(data.user) ? data.user : null;
        const rawRole = typeof user?.role === "string" ? user.role : "";
        const resolvedRole = roleMap[rawRole];
        if (!resolvedRole) {
          throw new Error("The session has an unsupported role.");
        }
        if (resolvedRole !== role) {
          const destinations: Record<Role, string> = {
            patient: "/appointments",
            doctor: "/doctor/dashboard",
            manager: "/manager/dashboard",
            admin: "/admin/dashboard",
          };
          router.replace(destinations[resolvedRole]);
          return;
        }
        if (active) {
          setSessionRole(resolvedRole);
          setSessionEmail(typeof user?.email === "string" ? user.email : "");
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setSessionError(
            cause instanceof Error
              ? cause.message
              : "Unable to verify your session."
          );
        }
      });

    return () => {
      active = false;
    };
  }, [role, router]);

  async function logout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSessionError("");
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setSessionError(data.message || "Unable to log out.");
        return;
      }
      router.replace("/login");
      router.refresh();
    } catch (cause) {
      setSessionError(
        cause instanceof Error ? cause.message : "Unable to log out."
      );
    }
  }

  if (sessionError) {
    return (
      <main className="workspace-message" role="alert">
        {sessionError}
      </main>
    );
  }
  if (!sessionRole) {
    return (
      <main className="workspace-message" role="status" aria-live="polite">
        Verifying your session…
      </main>
    );
  }

  const pageContent = (
    <>
      <div className="workspace-page-head">
        <div>
          <p className="workspace-page-head__eyebrow">
            LANKA CARE HOSPITAL <span>·</span> {roleLabels[role].toUpperCase()}
          </p>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <span className="workspace-page-head__mark" aria-hidden="true">✚</span>
      </div>
      {sessionError && (
        <p className="workspace-inline-error" role="alert">{sessionError}</p>
      )}
      {children}
    </>
  );

  return (
    <div className="workspace-page">
      <header className="workspace-topbar">
        <div className="workspace-topbar__main">
          <div className="workspace-topbar__brand">
            <Link href="/" className="site-brand" aria-label="MediChannel home">
              <span className="site-brand__mark" aria-hidden="true">✚</span>
              <span>MediChannel</span>
            </Link>
            <span className="workspace-topbar__hospital">
              Lanka Care Hospital <span>· Colombo</span>
            </span>
          </div>
          <div className="workspace-topbar__account">
            <NotificationsBell role={role} />
            <span className="workspace-topbar__role">{roleLabels[role]}</span>
            {sessionEmail && (
              <span className="workspace-topbar__email">{sessionEmail}</span>
            )}
            <form onSubmit={logout}>
              <button type="submit" className="workspace-logout">Log out</button>
            </form>
          </div>
        </div>
        <nav className="workspace-nav" aria-label={`${roleLabels[role]} pages`}>
          {navigation[role].map((item) => {
            const isActive =
              pathname === item.href ||
              pathname?.startsWith(`${item.href}/`) ||
              (role === "doctor" &&
                item.href === "/doctor/dashboard" &&
                Boolean(pathname?.startsWith("/doctor/")) &&
                !pathname?.startsWith("/doctor/consultation"));
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`workspace-nav__link${isActive ? " is-active" : ""}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="workspace-main">
        {role === "doctor" ? (
          <div className="workspace-doctor-layout">
            <aside className="workspace-doctor-sidebar">
              <p className="workspace-doctor-sidebar__heading">Today’s sessions</p>
              <nav aria-label="Doctor workspace">
                {doctorSidebar.map((item) => {
                  const active = item.activePaths.includes(pathname ?? "");
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`workspace-doctor-sidebar__link${active ? " is-active" : ""}`}
                    >
                      <span>{item.label}</span>
                      {item.badge && (
                        <span className="workspace-doctor-sidebar__badge">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </aside>
            <div className="workspace-doctor-content">{pageContent}</div>
          </div>
        ) : (
          pageContent
        )}
      </main>
      <Footer />
    </div>
  );
}
