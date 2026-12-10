"use client";

import { useEffect, useState } from "react";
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

/**
 * Small interactive island for the landing page. Everything else on the page is
 * a server component, so the hero markup is not hydrated in the browser.
 */
export default function LandingMetrics() {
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
    </>
  );
}
