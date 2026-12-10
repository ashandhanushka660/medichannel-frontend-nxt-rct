"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import PublicNotices from "@/components/common/public-notices";
import { apiRequest } from "@/lib/api";
import { colomboWeekRange } from "@/lib/dates";

type Metrics = {
  doctors: number | null;
  specialisations: number | null;
  sessionsThisWeek: number | null;
};

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rows(value: unknown, label: string): Row[] {
  if (!Array.isArray(value) || !value.every(isRow)) {
    throw new Error(`The hospital returned invalid ${label} data.`);
  }
  return value;
}

async function loadMetrics(): Promise<{
  metrics: Metrics;
  hasError: boolean;
}> {
  const results = await Promise.allSettled([
    apiRequest<unknown>("doctors").then((value) => rows(value, "doctor")),
    apiRequest<unknown>("specialisations").then((value) =>
      rows(value, "specialisation")
    ),
    apiRequest<unknown>("sessions").then((value) => rows(value, "session")),
  ]);
  const [doctors, specialisations, sessions] = results;
  const range = colomboWeekRange();
  const validSessions =
    sessions.status === "fulfilled" &&
    sessions.value.every((session) => typeof session.sessionDate === "string");

  return {
    metrics: {
      doctors: doctors.status === "fulfilled" ? doctors.value.length : null,
      specialisations:
        specialisations.status === "fulfilled"
          ? specialisations.value.length
          : null,
      sessionsThisWeek:
        validSessions && sessions.status === "fulfilled"
          ? sessions.value.filter(
              (session) =>
                (session.sessionDate as string) >= range.start &&
                (session.sessionDate as string) <= range.end
            ).length
          : null,
    },
    hasError:
      doctors.status === "rejected" ||
      specialisations.status === "rejected" ||
      sessions.status === "rejected" ||
      !validSessions,
  };
}

export default function PublicLanding() {
  const [metrics, setMetrics] = useState<Metrics>({
    doctors: null,
    specialisations: null,
    sessionsThisWeek: null,
  });
  const [metricsStatus, setMetricsStatus] = useState(
    "Live hospital figures are loading."
  );

  useEffect(() => {
    let active = true;
    loadMetrics()
      .then(({ metrics: nextMetrics, hasError }) => {
        if (!active) return;
        setMetrics(nextMetrics);
        setMetricsStatus(
          hasError
            ? "Some live hospital figures could not be loaded."
            : "Live hospital figures updated."
        );
      })
      .catch((cause: unknown) => {
        if (active) {
          setMetricsStatus(
            cause instanceof Error
              ? cause.message
              : "Unable to load live hospital figures."
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <section className="landing-hero">
        <div className="landing-hero__inner">
          <div className="landing-hero__grid">
            <div className="landing-hero__copy">
              <p className="landing-welcome">
                <span aria-hidden="true" />
                Welcome to Lanka Care Hospital, Colombo
              </p>
              <h1>
                Your doctor, <span>one tap away</span>
              </h1>
              <p className="landing-hero__description">
                We’re glad you’re here. Book a visit, follow your number live,
                or chat with your doctor online, so you spend less time waiting
                and more time feeling better.
              </p>
              <div className="landing-hero__actions">
                <Link className="landing-primary-action" href="/doctors">
                  Find a doctor <span aria-hidden="true">→</span>
                </Link>
                <Link className="landing-secondary-action" href="/login">
                  Log in
                </Link>
              </div>
              <p className="landing-register-prompt">
                New here? <Link href="/register">Create a free account</Link> —
                it only takes a minute.
              </p>
              <p className="landing-quick-access">
                Search doctors and sessions, see numbers left live, read{" "}
                <Link href="/notices">notices</Link>, <Link href="/register">register</Link>,{" "}
                <Link href="/login">log in</Link>.
              </p>
              <ul className="landing-benefits">
                <li><span aria-hidden="true">✓</span>Free to join</li>
                <li><span aria-hidden="true">✓</span>No phone queues</li>
              </ul>
            </div>

            <figure className="landing-hero__image-frame">
              <div className="landing-hero__image">
                <Image
                  src="/images/hero-doctor-1000.jpg"
                  alt="A smiling doctor talking with a patient, with MediChannel connecting hospitals, clinics, laboratories and patients"
                  fill
                  sizes="(max-width: 900px) 94vw, 52vw"
                  priority
                />
              </div>
            </figure>
          </div>

          <section className="landing-statistics" aria-label="Hospital statistics">
            {[
              ["Visiting doctors", metrics.doctors],
              ["Specialisations", metrics.specialisations],
              ["Sessions this week", metrics.sessionsThisWeek],
            ].map(([label, value]) => (
              <article className="landing-stat" key={label}>
                <strong>{value === null ? "—" : value}</strong>
                <span>{label}</span>
              </article>
            ))}
          </section>
          <p className="landing-metrics-status" role="status" aria-live="polite">
            {metricsStatus}
          </p>
          <PublicNotices />
        </div>
      </section>

      <section className="landing-how" aria-labelledby="landing-how-title">
        <div className="landing-how__heading">
          <h2 id="landing-how-title">How it works</h2>
          <p>Three simple steps to see your doctor.</p>
        </div>
        <div className="landing-how__steps">
          {[
            ["1", "Book in minutes", "Choose a doctor and a time. Get your number instantly."],
            ["2", "Follow your queue", "See who is being called now. We’ll alert you when your turn is near."],
            ["3", "Talk to a doctor", "Join your consultation when it’s your turn and get the care you need."],
          ].map(([number, title, description]) => (
            <article className="landing-step" key={number}>
              <span>{number}</span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
