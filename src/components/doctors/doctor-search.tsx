"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Pagination from "@/components/common/pagination";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import { apiRequest } from "@/lib/api";
import { earliestBookableDateInColombo } from "@/lib/dates";
type DoctorResponse = {
  doctorId: string;
  firstName: string;
  lastName: string;
  qualification: string | null;
  biography: string | null;
  specialisation: string;
  consultationFee: number | null;
  available: boolean;
};

type Doctor = {
  id: string;
  fullName: string;
  specialisation: string;
  qualifications: string | null;
  fee: number | null;
  bio: string | null;
  available: boolean;
};

const PAGE_SIZE = 25;

export default function DoctorSearch() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    apiRequest<DoctorResponse[]>("doctors", { signal: controller.signal })
      .then((rows) => {
        if (controller.signal.aborted) return;
        setPage(0);
        setDoctors(
          rows.map((doctor) => ({
            id: doctor.doctorId,
            fullName: `${doctor.firstName} ${doctor.lastName}`,
            specialisation: doctor.specialisation,
            qualifications: doctor.qualification,
            fee: doctor.consultationFee,
            bio: doctor.biography,
            available: doctor.available,
          }))
        );
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "Could not load doctors.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

  const filtered = doctors.filter((doctor) =>
    `${doctor.fullName} ${doctor.specialisation}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(totalPages - 1, 0));
  const visibleDoctors = filtered.slice(
    currentPage * PAGE_SIZE,
    (currentPage + 1) * PAGE_SIZE
  );
  const bookingDate = earliestBookableDateInColombo("MORNING");

  return (
    <div>
      <input
        className="field mb-6"
        placeholder="Search doctor or specialisation..."
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setPage(0);
        }}
      />

      {loading && (
        <p className="muted">
          <LoadingIndicator label="Loading doctors..." />
        </p>
      )}
      {error && <p className="rounded-lg bg-red-50 p-4 text-red-700">{error}</p>}

      {!loading && !error && (
        <DataStatus
          count={filtered.length}
          noun={filtered.length === 1 ? "doctor" : "doctors"}
          className="card text-slate-500"
          emptyMessage="No doctors found."
        />
      )}

      <div className="grid gap-5 md:grid-cols-2">
        {visibleDoctors.map((doctor) => (
          <article className="card" key={doctor.id}>
            <h2 className="text-lg font-bold">{doctor.fullName}</h2>
            <p className="mt-1 text-sm text-blue-700">
              {doctor.specialisation}
            </p>
            <p className="mt-3 text-sm text-slate-500">
              {doctor.qualifications || "Qualifications not provided"}
            </p>
            <p className="mt-4 font-bold">
              {doctor.fee === null
                ? "Consultation fee not set"
                : `LKR ${doctor.fee.toLocaleString()}`}
            </p>
            <p className="mt-2 text-sm text-slate-500">
              {doctor.bio || ""}
            </p>
            {!doctor.available && (
              <p className="mt-2 text-sm font-medium text-amber-700">Not currently available</p>
            )}
            {doctor.available && (
              <Link
                className="primary-button mt-4 inline-flex"
                href={`/appointments?${new URLSearchParams({
                  date: bookingDate,
                  period: "MORNING",
                  consultationType: "PHYSICAL",
                  doctorId: doctor.id,
                })}`}
              >
                Make a booking
              </Link>
            )}
          </article>
        ))}
      </div>

      {!loading && !error && (
        <Pagination
          page={currentPage}
          pageSize={PAGE_SIZE}
          totalElements={filtered.length}
          totalPages={totalPages}
          onPageChange={setPage}
          label="doctors"
        />
      )}
    </div>
  );
}
