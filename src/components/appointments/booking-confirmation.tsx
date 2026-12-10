"use client";

import type { FormEvent } from "react";
import {
  CLINIC_SLOTS,
  periodRange,
  type ClinicPeriod,
} from "@/lib/clinic-schedule";

type BookingDoctor = {
  firstName: string;
  lastName: string;
  specialisation: string;
  consultationFee: number | null;
};

type BookingConfirmationProps = {
  doctor: BookingDoctor | null;
  appointmentDate: string;
  minimumDate: string;
  period: ClinicPeriod;
  consultationType: "PHYSICAL" | "ONLINE";
  reason: string;
  error: string;
  saving: boolean;
  availabilityVerified: boolean;
  checkingAvailability: boolean;
  onAppointmentDateChange: (date: string) => void;
  onPeriodChange: (period: ClinicPeriod) => void;
  onCheckAvailability: () => void;
  onReasonChange: (reason: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

export default function BookingConfirmation({
  doctor,
  appointmentDate,
  minimumDate,
  period,
  consultationType,
  reason,
  error,
  saving,
  availabilityVerified,
  checkingAvailability,
  onAppointmentDateChange,
  onPeriodChange,
  onCheckAvailability,
  onReasonChange,
  onSubmit,
}: BookingConfirmationProps) {
  const selectedPeriod = CLINIC_SLOTS.find((slot) => slot.key === period);

  return (
    <aside
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-6"
      aria-label="Booking confirmation"
    >
      <header className="bg-orange-500 px-5 py-4 text-white">
        <h2 className="font-bold">
          {doctor
            ? `Book: Dr. ${doctor.firstName} ${doctor.lastName}`
            : "Confirm your booking"}
        </h2>
        <p className="mt-1 text-sm text-orange-50">
          {doctor
            ? `${doctor.specialisation} · ${consultationType === "ONLINE" ? "Online" : "Physical"}`
            : "Select an available doctor to continue."}
        </p>
      </header>

      <div className="grid gap-4 p-5">
        {doctor ? (
          <>
            <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-1">
              <div>
                <dt className="font-semibold text-slate-700">Appointment date</dt>
                <dd className="mt-1">
                  <input
                    className="field"
                    type="date"
                    min={minimumDate}
                    value={appointmentDate}
                    onChange={(event) =>
                      onAppointmentDateChange(event.target.value)
                    }
                    required
                  />
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-700">Time slot</dt>
                <dd className="mt-1">
                  <select
                    className="field"
                    value={period}
                    onChange={(event) =>
                      onPeriodChange(event.target.value as ClinicPeriod)
                    }
                  >
                    {CLINIC_SLOTS.map((slot) => (
                      <option key={slot.key} value={slot.key}>
                        {slot.label} · {periodRange(slot.key)}
                      </option>
                    ))}
                  </select>
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-700">Consultation fee</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {doctor.consultationFee === null
                    ? "Fee not published"
                    : `LKR ${doctor.consultationFee.toLocaleString()}`}
                </dd>
              </div>
            </dl>

            {!availabilityVerified ? (
              <div className="grid gap-2">
                <p className="text-sm text-amber-800" role="status">
                  Check that this doctor is still available for the selected date and time slot.
                </p>
                <button
                  className="secondary-button w-full"
                  type="button"
                  onClick={onCheckAvailability}
                  disabled={!appointmentDate || checkingAvailability || saving}
                >
                  {checkingAvailability
                    ? "Checking availability…"
                    : "Check updated availability"}
                </button>
              </div>
            ) : (
              <p className="text-sm text-emerald-700" role="status">
                Availability confirmed for {selectedPeriod?.label.toLowerCase()}.
              </p>
            )}

            <form onSubmit={onSubmit} className="grid gap-4">
              <label className="text-sm font-semibold text-slate-700">
                What would you like to see the doctor about?
                <textarea
                  className="field mt-1 min-h-28 font-normal"
                  minLength={5}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => onReasonChange(event.target.value)}
                  required
                />
                <span className="mt-1 block text-xs font-normal text-slate-500">
                  Enter 5–500 characters.
                </span>
              </label>

              <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
                Your queue number is assigned when the request is created.
                The appointment appears as pending payment. Payment becomes
                available after the doctor accepts your booking.
              </p>

              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                >
                  {error}
                </p>
              )}

              <button
                className="w-full rounded-lg bg-orange-500 px-4 py-3 font-semibold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-60"
                type="submit"
                disabled={saving || checkingAvailability || !availabilityVerified}
              >
                {saving ? "Confirming booking…" : "Confirm booking"}
              </button>
              <p className="text-xs text-slate-500">
                The doctor must accept your request before you can pay.
              </p>
            </form>
          </>
        ) : (
          <p className="text-sm text-slate-600" role="status">
            Search availability, then add a doctor to review your date, time slot,
            and reason before confirming.
          </p>
        )}

        {error && !doctor && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}
      </div>
    </aside>
  );
}
