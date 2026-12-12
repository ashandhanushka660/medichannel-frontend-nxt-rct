"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import Footer from "@/components/common/footer";
import { LoadingIndicator } from "@/components/common/loading-indicator";
import NotificationBell from "@/components/common/notification-bell";
import { apiRequest } from "@/lib/api";
import { hasSessionHint } from "@/lib/session-cookie";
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
      label: "Past consultations",
      href: "/doctor/past-consultations",
    },
    {
      label: "Consultation window",
      href: "/doctor/consultation#consultation-window",
    },
  ],
  manager: [
    { label: "Dashboard", href: "/manager/dashboard" },
    { label: "Doctors", href: "/manager/doctors" },
    { label: "Session management", href: "/manager/sessions" },
    { label: "Reception", href: "/manager/reception" },
    { label: "Notices", href: "/manager/notices" },
    { label: "Feedback", href: "/manager/feedback" },
    { label: "Reports", href: "/manager/reports" },
  ],
  admin: [
    { label: "Dashboard", href: "/admin/dashboard" },
    { label: "Staff Accounts", href: "/admin/users" },
    { label: "Rooms", href: "/admin/rooms" },
    { label: "Audit Logs", href: "/admin/audit-logs" },
  ],
};

function subscribeToHashChanges(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}

function getCurrentHash() {
  return window.location.hash;
}

function getServerHash() {
  return "";
}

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
  const [doctorName, setDoctorName] = useState("");
  const [sessionError, setSessionError] = useState("");
  const currentHash = useSyncExternalStore(
    subscribeToHashChanges,
    getCurrentHash,
    getServerHash
  );
  const items = navigation[role];

  useEffect(() => {
    let active = true;

    verifyWorkspaceSession({
      expectedRole: role,
      sessionHint: hasSessionHint(),
    }).then((outcome) => {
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
      if (role === "doctor") {
        apiRequest<{ firstName: string; lastName: string }>("doctor/profile")
          .then((profile) => {
            const name = `${profile.firstName ?? ""} ${profile.lastName ?? ""}`.trim();
            if (active && name) setDoctorName(name);
          })
          .catch(() => {
            // Fall back to the signed-in email in the top bar.
          });
      }
    });

    return () => {
      active = false;
    };
  }, [role, router]);

  async function logout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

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
        href: "/doctor/past-consultations",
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
              <span className="workspace-topbar__role workspace-topbar__role--doctor">
                Doctor
              </span>
              <span className="workspace-topbar__email">
                {doctorName ? `Dr. ${doctorName}` : sessionEmail || "Signed in"}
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
              const [itemPath] = item.href.split("#");
              const isActive =
                itemPath === "/doctor/sessions"
                  ? pathname === "/doctor/dashboard" ||
                    pathname === "/doctor/sessions"
                  : pathname === itemPath;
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

  if (role === "manager") {
    const primaryItems: Item[] = [
      { label: "Manager dashboard", href: "/manager/dashboard" },
      { label: "Session management", href: "/manager/sessions" },
    ];

    return (
      <div className={styles.managerShell}>
        <header className={styles.managerTopbar}>
          <div className={styles.managerTopbarInner}>
            <div className={styles.managerBrandGroup}>
              <Link href="/" className={styles.managerBrand}>
                <span className={styles.managerBrandMark} aria-hidden="true">
                  +
                </span>
                <span>MediChannel</span>
              </Link>
              <span className={styles.managerHospital}>
                Lanka Care Hospital · Colombo
              </span>
            </div>
            <nav
              className={styles.managerTopnav}
              aria-label="Manager primary navigation"
            >
              {primaryItems.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`${styles.managerTopnavLink}${isActive ? ` ${styles.managerTopnavLinkActive}` : ""}`}
                    aria-current={isActive ? "page" : undefined}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <div className={styles.managerAccount}>
              <span className={styles.managerRole}>Manager portal</span>
              <span className={styles.managerEmail}>
                {sessionEmail || "Signed in"}
              </span>
              <form onSubmit={logout}>
                <button className={styles.managerLogout} type="submit">
                  Log out
                </button>
              </form>
            </div>
          </div>
        </header>

        <div className={styles.managerLayout}>
          <aside className={styles.managerSidebar}>
            <p className={styles.managerSidebarHeading}>Manager workspace</p>
            <nav
              aria-label="Manager pages"
              className={styles.managerSidebarNav}
            >
              {items.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`${styles.managerSidebarLink}${isActive ? ` ${styles.managerSidebarLinkActive}` : ""}`}
                    aria-current={isActive ? "page" : undefined}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </aside>
          <main className={styles.managerMain}>
            {showPageHeading && (
              <div className={styles.managerPageHead}>
                <p className={styles.managerEyebrow}>Manager workspace</p>
                <h1>{title}</h1>
                <p>{description}</p>
              </div>
            )}
            {children}
          </main>
        </div>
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

  return null;
}
