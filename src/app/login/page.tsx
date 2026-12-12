"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Navbar from "@/components/common/navbar";
import Footer from "@/components/common/footer";
import { Spinner } from "@/components/common/loading-indicator";

type LoginResponse = {
  user: {
    role: "CUSTOMER" | "DOCTOR" | "MANAGER" | "ADMIN";
  };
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
  const [showPassword, setShowPassword] = useState(false);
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
        credentials: "same-origin",
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Login failed.");
      }

      const result = data as LoginResponse;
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
    <>
      <Navbar />
      <main id="main-content" className="login-page">
        <section className="login-page__promo" aria-label="About MediChannel">
          <div className="login-page__promo-copy">
            <h1>Skip the phone queue.</h1>
            <p>
              Book a doctor, follow your number live and consult online, all in
              one place at Lanka Care Hospital.
            </p>
          </div>
          <p className="login-page__emergency">Emergency? Call 1990</p>
        </section>

        <section className="login-page__panel">
          <div className="login-card">
            <header className="login-card__head">
              <h2>Welcome back</h2>
              <p>Log in to book and manage your appointments.</p>
            </header>

            <form onSubmit={handleSubmit} className="login-card__form">
              <label className="login-card__field">
                Email
                <input
                  className="field"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </label>

              <label className="login-card__field">
                Password
                <span className="login-card__password">
                  <input
                    className="field"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="login-card__show"
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </span>
              </label>

              {status && (
                <p role="status" className="login-card__status">
                  {loading && <Spinner small />}
                  {status}
                </p>
              )}
              {error && (
                <p role="alert" className="login-card__error">
                  {error}
                </p>
              )}

              <button
                className="login-card__submit"
                type="submit"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <Spinner small /> Please wait...
                  </>
                ) : (
                  "Log In"
                )}
              </button>
            </form>

            <p className="login-card__register">
              New patient?{" "}
              <Link href="/register">Create an account</Link>
            </p>
            <p className="login-card__note">
              Doctor and manager accounts are created by the hospital IT
              administrator.
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
