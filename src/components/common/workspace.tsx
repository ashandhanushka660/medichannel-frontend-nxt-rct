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

type Item = {
  label: string;
  href: string;
};

const navigation: Record<string, Item[]> = {
  patient: [
    { label: "My Appointments", href: "/appointments" },
    { label: "Find Doctors", href: "/doctors" },
    { label: "My Profile", href: "/profile" },
    { label: "Consultation", href: "/consultation" },
  ],
  doctor: [
    { label: "Dashboard", href: "/doctor/dashboard" },
    { label: "My Sessions", href: "/doctor/sessions" },
    { label: "Consultations", href: "/doctor/consultation" },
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
    { label: "Audit Logs", href: "/admin/audit-logs" },
  ],
};

export default function Workspace({
  role,
  title,
  description,
  children,
}: {
  role: "patient" | "doctor" | "manager" | "admin";
  title: string;
  description: string;
  children?: ReactNode;
}) {
  const router = useRouter();
  const [sessionRole, setSessionRole] = useState<
    "patient" | "doctor" | "manager" | "admin" | null
  >(null);
  const [sessionError, setSessionError] = useState("");
  const items = navigation[role];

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
    return <p role="alert" className="p-6 text-red-700">{sessionError}</p>;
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
