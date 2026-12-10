import { Suspense } from "react";
import PatientConsultationRecord from "@/components/appointments/patient-consultation-record";

export default function ConsultationPage() {
  return (
    <Suspense fallback={<p className="p-6 text-slate-600">Loading consultation…</p>}>
      <PatientConsultationRecord />
    </Suspense>
  );
}
