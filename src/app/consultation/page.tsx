import { Suspense } from "react";
import PatientConsultationRoom from "@/components/appointments/patient-consultation-room";

export default function ConsultationPage() {
  return (
    <Suspense
      fallback={<p className="p-6 text-slate-600">Loading consultation…</p>}
    >
      <PatientConsultationRoom />
    </Suspense>
  );
}
