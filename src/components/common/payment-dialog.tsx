"use client";

import { useState, type FormEvent } from "react";
import { Spinner } from "@/components/common/loading-indicator";
import { apiRequest } from "@/lib/api";

type PaymentMethod = "CASH" | "CARD";

type PaymentAppointment = {
  appointmentId: string;
  bookingReference: string;
  doctorName: string;
  sessionDate: string;
  consultationFeeLkr: number;
};

export default function PaymentDialog({
  appointment,
  onClose,
  onPaid,
}: {
  appointment: PaymentAppointment;
  onClose: () => void;
  onPaid: () => void | Promise<void>;
}) {
  const [method, setMethod] = useState<PaymentMethod>("CARD");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      // The amount is derived by the backend; only the method is submitted.
      await apiRequest(`appointments/${appointment.appointmentId}/payments`, {
        method: "POST",
        body: JSON.stringify({ method } satisfies { method: PaymentMethod }),
      });
      setSuccess(true);
      void onPaid();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to record payment."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        className="card w-full max-w-lg"
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-dialog-title"
      >
        <h2 id="payment-dialog-title" className="text-lg font-bold">
          How to pay
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          Choose a payment method below. The amount is set by the hospital for
          this appointment. Simulated payment only - no real card gateway is used.
        </p>

        <dl className="mt-5 space-y-2 rounded-xl bg-slate-50 p-4 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-slate-500">Appointment</dt>
            <dd className="font-semibold">{appointment.bookingReference}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-slate-500">Doctor</dt>
            <dd className="font-semibold">{appointment.doctorName}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-slate-500">Session date</dt>
            <dd className="font-semibold">{appointment.sessionDate}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-2">
            <dt className="font-medium text-slate-700">Amount due</dt>
            <dd className="text-lg font-bold">
              LKR {appointment.consultationFeeLkr.toLocaleString()}
            </dd>
          </div>
        </dl>

        <form onSubmit={confirm} className="mt-5">
          <fieldset disabled={saving || success}>
            <legend className="text-sm font-semibold text-slate-700">
              Payment method
            </legend>
            <div className="mt-3 flex flex-wrap gap-4">
              {(["CASH", "CARD"] as const).map((option) => (
                <label key={option} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="payment-method"
                    value={option}
                    checked={method === option}
                    onChange={() => setMethod(option)}
                  />
                  {option === "CASH" ? "Cash" : "Card"}
                </label>
              ))}
            </div>
          </fieldset>

          {success && (
            <p
              role="status"
              className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800"
            >
              Payment successful - recorded by the backend. No real transaction was made.
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </p>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="submit"
              className="primary-button disabled:cursor-not-allowed disabled:opacity-60"
              disabled={saving || success}
            >
              {success ? (
                "Payment recorded"
              ) : saving ? (
                <>
                  <Spinner small /> Please wait...
                </>
              ) : (
                "Confirm payment"
              )}
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={onClose}
              disabled={saving}
            >
              Close
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
