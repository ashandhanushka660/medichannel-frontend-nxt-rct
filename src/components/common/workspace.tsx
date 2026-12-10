"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Footer from "@/components/common/footer";
import { LoadingIndicator } from "@/components/common/loading-indicator";
import NotificationBell from "@/components/common/notification-bell";
import { verifyWorkspaceSession } from "@/lib/workspace-session";
import styles from "./workspace.module.css";

export const WorkspaceIdentityContext = createContext({ email: "" });

type Item = {
  label: string;
  href: string;
};

const navigation: Record<string, Item[]> = {
  patient: [
    { label: "Find Doctors", href: "/doctors" },
    { label: "My appointments", href: "/appointments" },
    { label: "My Profile", href: "/profile" },
    { label: "Consultation", href: "/consultation" },
  ],
  doctor: [
    { label: "Sessions and appointments", href: "/doctor/sessions" },
    {
      label: "Consultation window",
      href: "/doctor/consultation#consultation-window",
    },
  ],
  manager: [
    { label: "Dashboard", href: "/manager/dashboard" },
    { label: "Doctors", href: "/manager/doctors" },
    { label: "Sessions", href: "/manager/sessions" },
    { label: "Reception", href: "/manager/reception" },
    { label: "Reports", href: "/manager/reports" },
  ],
  admin: [
    { label: "Dashboard", href: "/admin/dashboard" },
    { label: "Staff Accounts", href: "/admin/users" },
    { label: "Rooms", href: "/admin/rooms" },
    { label: "Audit Logs", href: "/admin/audit-logs" },
  ],
};

export default function Workspace({
  role,
  title,
  description,
  showPageHeading = true,
  children,
}: {
  role: "patient" | "doctor" | "manager" | "admin";
  title: string;
  description: string;
  showPageHeading?: boolean;
  children?: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [sessionRole, setSessionRole] = useState<
    "patient" | "doctor" | "manager" | "admin" | null
  >(null);
  const [sessionEmail, setSessionEmail] = useState("");
  const [sessionError, setSessionError] = useState("");
  const [currentHash, setCurrentHash] = useState("");
  const items = navigation[role];

  useEffect(() => {
    const updateHash = () => setCurrentHash(window.location.hash);
    updateHash();
    window.addEventListener("hashchange", updateHash);
    return () => window.removeEventListener("hashchange", updateHash);
  }, [pathname]);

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
      setSessionEmail(outcome.email ?? "");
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
    sessionStorage.removeItem("mc_tab_user");
    router.replace("/login");
    router.refresh();
  }

  if (sessionError) {
    return <p role="alert" className="p-6 text-red-700">{sessionError}</p>;
  }
  if (!sessionRole) {
    return (
      <p className="p-6 text-slate-600">
        <LoadingIndicator label="Verifying your session…" />
      </p>
    );
  }

  if (role === "patient") {
    return (
      <div className={styles.patientShell}>
        <header className={styles.patientHeader}>
          <div className={styles.patientHeaderTop}>
            <div className={styles.patientBrandGroup}>
              <Link href="/" className={styles.patientBrand}>
                <span className={styles.patientBrandMark} aria-hidden="true">
                  ✚
                </span>
                <span>MediChannel</span>
              </Link>
              <span className={styles.patientHospital}>
                Lanka Care Hospital · Colombo
              </span>
            </div>
            <div className={styles.patientHeaderActions}>
              <NotificationBell />
              <span className={styles.patientPortal}>Patient portal</span>
              <span className={styles.patientEmail}>
                {sessionEmail || "Signed in"}
              </span>
              <form onSubmit={logout}>
                <button className={styles.patientLogout} type="submit">
                  Log out
                </button>
              </form>
            </div>
          </div>
          <nav className={styles.patientNav} aria-label="Patient pages">
            {items.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`${styles.patientNavLink} ${
                    isActive ? styles.patientNavLinkActive : ""
                  }`}
                  aria-current={isActive ? "page" : undefined}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </header>

        <main className={styles.patientContent}>
          {pathname !== "/appointments" && showPageHeading && (
            <div className={styles.patientPageHeading}>
              <h1>{title}</h1>
              <p>{description}</p>
            </div>
          )}
          {children}
        </main>
        <Footer />
      </div>
    );
  }

  if (role === "doctor") {
    const sidebarItems: Item[] = [
      { label: "Today's sessions", href: "/doctor/dashboard" },
      { label: "Patient list", href: "/doctor/sessions#patient-list" },
      {
        label: "Past consultations",
        href: "/doctor/consultation#history",
      },
      { label: "Notes", href: "/doctor/consultation#notes" },
      {
        label: "Consultation window",
        href: "/doctor/consultation#consultation-window",
      },
    ];

    return (
      <div className="workspace-page">
        <header className="workspace-topbar">
          <div className="workspace-topbar__main">
            <div className="workspace-topbar__brand">
              <Link
                href="/"
                className="text-lg font-extrabold tracking-tight text-[#264858] sm:text-xl"
              >
                MediChannel
              </Link>
              <span className="workspace-topbar__hospital">
                Lanka Care Hospital <span>· Colombo</span>
              </span>
            </div>
            <div className="workspace-topbar__account">
              <span className="workspace-topbar__role">Doctor portal</span>
              <span className="workspace-topbar__email">
                {sessionEmail || "Signed in"}
              </span>
              <form onSubmit={logout}>
                <button className="workspace-logout" type="submit">
                  Log out
                </button>
              </form>
            </div>
          </div>
          <nav className="workspace-nav" aria-label="Doctor primary navigation">
            {items.map((item) => {
              const isActive =
                item.href === "/doctor/sessions"
                  ? pathname === "/doctor/dashboard" ||
                    pathname === "/doctor/sessions"
                  : pathname === "/doctor/consultation";
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`workspace-nav__link${isActive ? " is-active" : ""}`}
                  aria-current={isActive ? "page" : undefined}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </header>

        <main className="workspace-main">
          <div className="workspace-doctor-layout">
            <aside className="workspace-doctor-sidebar">
              <p className="workspace-doctor-sidebar__heading">
                Doctor workspace
              </p>
              <nav aria-label="Doctor workspace pages">
                {sidebarItems.map((item) => {
                  const [itemPath, itemAnchor] = item.href.split("#");
                  const itemHash = itemAnchor ? `#${itemAnchor}` : "";
                  const isDefaultRoute =
                    !currentHash &&
                    ((pathname === "/doctor/sessions" &&
                      item.label === "Patient list") ||
                      (pathname === "/doctor/consultation" &&
                        item.label === "Consultation window"));
                  const isActive =
                    pathname === itemPath &&
                    (itemHash
                      ? currentHash === itemHash || isDefaultRoute
                      : true);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`workspace-doctor-sidebar__link${isActive ? " is-active" : ""}`}
                      aria-current={isActive ? "page" : undefined}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </aside>
            <div className="workspace-doctor-content">
              {showPageHeading && (
                <div className="workspace-page-head">
                  <div>
                    <p className="workspace-page-head__eyebrow">
                      DOCTOR WORKSPACE <span>·</span> {title}
                    </p>
                    <h1>{title}</h1>
                    <p>{description}</p>
                  </div>
                  <span className="workspace-page-head__mark" aria-hidden="true">
                    +
                  </span>
                </div>
              )}
              {children}
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (role === "admin") {
    return (
      <WorkspaceIdentityContext.Provider value={{ email: sessionEmail }}>
        <div className={styles.adminShell}>
          <header className={styles.adminHeader}>
            <Link href="/" className={styles.adminBrand}>
              <span className={styles.adminBrandMark} aria-hidden="true">
                +
              </span>
              <span>MediChannel</span>
            </Link>
            <span className={styles.adminHeaderRole}>Admin</span>
            <div className={styles.adminHeaderAccount}>
              <span className={styles.adminAccountBadge}>ADMIN</span>
              <span className={styles.adminEmail}>{sessionEmail || "Signed in"}</span>
              <form onSubmit={logout}>
                <button className={styles.adminLogout} type="submit">
                  Log out
                </button>
              </form>
            </div>
          </header>
          <div className={styles.adminLayout}>
            <aside className={styles.adminSidebar}>
              <nav aria-label="Admin pages" className={styles.adminNavigation}>
                {items.map((item) => {
                  const isActive = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`${styles.adminNavigationLink}${isActive ? ` ${styles.adminNavigationLinkActive}` : ""}`}
                      aria-current={isActive ? "page" : undefined}
                    >
                      {item.label === "Staff Accounts" ? "Accounts" : item.label}
                    </Link>
                  );
                })}
              </nav>
            </aside>
            <main className={styles.adminMain}>{children}</main>
          </div>
        </div>
      </WorkspaceIdentityContext.Provider>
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
          <nav className="flex min-w-0 max-w-full gap-2 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 md:py-3"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </aside>

        <main className="min-w-0">
          <div className="mb-7">
            <h1 className="page-title">{title}</h1>
            <p className="mt-2 text-sm text-slate-500">{description}</p>
          </div>
          {children}
        </main>
      </div>
      <Footer />
    </div>
  );
}
