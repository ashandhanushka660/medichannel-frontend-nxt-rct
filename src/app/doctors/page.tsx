import PublicLayout from "@/components/common/public-layout";
import DoctorDirectory from "@/components/doctors/doctor-directory";

export default function DoctorsPage() {
  return (
    <PublicLayout>
      <DoctorDirectory />
    </PublicLayout>
  );
}
