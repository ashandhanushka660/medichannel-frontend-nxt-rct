"use client"
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import LandingMetrics from "@/components/common/landing-metrics";
import PublicNotices from "@/components/common/public-notices";

const HOW_IT_WORKS_PAGES = [
  {
    subtitle: "Three simple steps to see your doctor.",
    steps: [
      {
        number: 1,
        title: "Book in minutes",
        description:
          "Choose a doctor and a time. Get your number instantly.",
      },
      {
        number: 2,
        title: "Follow your queue",
        description:
          "See who is being called now. We’ll alert you when your turn is near.",
      },
      {
        number: 3,
        title: "Talk to a doctor",
        description:
          "Join your consultation when it’s your turn and get the care you need.",
      },
    ],
  },
  {
    subtitle: "Three more ways to make the most of your visit.",
    steps: [
      {
        number: 4,
        title: "Pay securely",
        description:
          "Pay your consultation fee online before you arrive.",
      },
      {
        number: 5,
        title: "Get your summary",
        description:
          "Your doctor’s notes and prescription appear in your account after the visit.",
      },
      {
        number: 6,
        title: "Leave feedback",
        description:
          "Rate your visit and help other patients choose with confidence.",
      },
    ],
  },
];

export default function PublicLanding() {
  const [howPage, setHowPage] = useState(0);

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
                <Link className="login-button" href="/login">
                  Log in to book
                </Link>
              </div>
              <p className="landing-register-prompt">
                New here? <Link href="/register">Create a free account</Link> —
                it only takes a minute.
              </p>
              <p className="landing-quick-access">
                Search doctors and sessions, see numbers left live, read{" "}
                <Link href="/notices">notices</Link>,{" "}
                <Link href="/register">register</Link>,{" "}
                <Link href="/login">log in</Link>.
              </p>
              <ul className="landing-benefits">
                <li>
                  <span aria-hidden="true">✓</span>Free to join
                </li>
                <li>
                  <span aria-hidden="true">✓</span>No phone queues
                </li>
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

          <LandingMetrics />
          <PublicNotices />
        </div>
      </section>

      <section className="landing-how" aria-labelledby="landing-how-title">
        <div className="landing-how__pager" aria-label="How it works pages">
          <p className="landing-how__pager-status" aria-live="polite">
            Page {howPage + 1} of {HOW_IT_WORKS_PAGES.length}
          </p>
          <button
            type="button"
            className="landing-how__pager-button"
            onClick={() => setHowPage((page) => Math.max(0, page - 1))}
            disabled={howPage === 0}
          >
            Previous
          </button>
          {HOW_IT_WORKS_PAGES.map((page, index) => (
            <button
              key={page.subtitle}
              type="button"
              className={`landing-how__pager-button landing-how__pager-button--page${
                howPage === index ? " is-active" : ""
              }`}
              onClick={() => setHowPage(index)}
              aria-label={`Go to page ${index + 1} of How it works`}
              aria-current={howPage === index ? "page" : undefined}
            >
              {index + 1}
            </button>
          ))}
          <button
            type="button"
            className="landing-how__pager-button"
            onClick={() =>
              setHowPage((page) =>
                Math.min(HOW_IT_WORKS_PAGES.length - 1, page + 1)
              )
            }
            disabled={howPage === HOW_IT_WORKS_PAGES.length - 1}
          >
            Next
          </button>
        </div>
        <div className="landing-how__heading">
          <h2 id="landing-how-title">How it works</h2>
          <p>{HOW_IT_WORKS_PAGES[howPage].subtitle}</p>
        </div>
        <div className="landing-how__steps">
          {HOW_IT_WORKS_PAGES[howPage].steps.map(
            ({ number, title, description }) => (
              <article className="landing-step-card" key={number}>
                <span aria-hidden="true">{number}</span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            )
          )}
        </div>
      </section>
    </>
  );
}
