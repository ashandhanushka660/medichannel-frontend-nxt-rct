"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PublicLayout from "@/components/common/public-layout";
import { Spinner } from "@/components/common/loading-indicator";

type LoginResponse = {
  user: {
    role: "CUSTOMER" | "DOCTOR" | "MANAGER" | "ADMIN";
  };
  token?: string;
};

function safeInternalReturnTo(value: string | null) {
  if (!value?.startsWith("/") || value.startsWith("//")) return null;
  const destination = new URL(value, window.location.origin);
  if (destination.origin !== window.location.origin) return null;
  return `${destination.pathname}${destination.search}${destination.hash}`;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError("");
    setStatus("Contacting the authentication service...");
    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Login failed.");
      }

      const result = data as LoginResponse;
      // The public shell restores a session only from this tab's token.
      if (result.token) {
        try {
          sessionStorage.setItem("mc_tab_token", result.token);
        } catch {}
      }
      const destinations = {
        CUSTOMER: "/appointments",
        DOCTOR: "/doctor/dashboard",
        MANAGER: "/manager/dashboard",
        ADMIN: "/admin/dashboard",
      };

      const returnTo = new URLSearchParams(window.location.search).get("returnTo");
      const safeReturnTo = safeInternalReturnTo(returnTo);
      const destination =
        result.user.role === "CUSTOMER" && safeReturnTo
          ? safeReturnTo
          : destinations[result.user.role];
      router.push(destination);
      router.refresh();
    } catch (err) {
      setStatus("");
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicLayout>
      <div className="mx-auto max-w-md card">
        <h1 className="page-title">Welcome Back</h1>
        <p className="mb-6 mt-2 text-sm text-slate-500">
          Log in to your MediChannel account.
        </p>
        <p className="login-session-note" role="note">
          Access tokens currently expire 15 minutes after sign-in and this
          frontend cannot renew them automatically yet. If the API expires your
          token, sign in again to resume your page.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block text-sm font-medium">
            Email Address
            <input
              className="field"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>

          <label className="block text-sm font-medium">
            Password
            <input
              className="field"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>

          {status && (
            <p role="status" className="flex items-center gap-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
              {loading && <Spinner small />}
              {status}
            </p>
          )}
          {error && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          <button className="primary-button w-full" disabled={loading}>
            {loading ? (
              <>
                <Spinner small /> Please wait...
              </>
            ) : (
              "Login"
            )}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-500">
          Do not have an account? <Link className="text-blue-700" href="/register">Register</Link>
        </p>
      </div>
    </PublicLayout>
  );
}
