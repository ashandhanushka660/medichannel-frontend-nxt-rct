"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Footer from "@/components/common/footer";
import { LoadingIndicator } from "@/components/common/loading-indicator";
import { verifyWorkspaceSession } from "@/lib/workspace-session";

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
    const storage =
      typeof sessionStorage !== "undefined" ? sessionStorage : null;

    verifyWorkspaceSession({ expectedRole: role, storage }).then((outcome) => {
      if (!active) return;
      if (outcome.status === "redirect") {
        if (outcome.destination === "/login") {
          const returnTo = `${window.location.pathname}${window.location.search}`;
          if (active) {
            router.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`);
          }
        } else {
          router.replace(outcome.destination);
        }
        return;
      }
      if (outcome.status === "error") {
        setSessionError(outcome.message);
        return;
      }
      setSessionRole(outcome.role);
    });

    return () => {
      active = false;
    };
  }, [role, router]);

  async function logout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const tabToken = sessionStorage.getItem("mc_tab_token");
    const headers: Record<string, string> = { "X-Medichannel-Tab": "1" };
    if (tabToken) headers.Authorization = `Bearer ${tabToken}`;

    const response = await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
      headers,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      setSessionError(data.message || "Unable to log out.");
      return;
    }
    sessionStorage.removeItem("mc_tab_token");
    router.replace("/login");
    router.refresh();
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
      <p className="p-6 text-slate-600">
        <LoadingIndicator label="Verifying your session…" />
      </p>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-white px-4 py-3 sm:gap-4 sm:px-6 sm:py-4">
        <Link href="/" className="text-lg font-extrabold text-blue-700 sm:text-xl">
          MediChannel
        </Link>
        <div className="flex items-center gap-4 text-sm">
          <span className="rounded-full bg-blue-50 px-3 py-1 font-semibold uppercase text-blue-700">
            {role}
          </span>
          <form onSubmit={logout}>
            <button className="text-slate-600 hover:text-red-600">
              Logout
            </button>
          </form>
        </div>
      </header>

      <div className="mx-auto grid min-w-0 max-w-7xl flex-1 gap-4 px-3 py-5 sm:gap-6 sm:px-4 sm:py-7 md:grid-cols-[230px_1fr]">
        <aside className="card h-fit min-w-0">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400 md:mb-4">
            Navigation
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
          {children}
        </main>
      </div>
      <Footer />
    </div>
  );
}
