import type { Metadata } from "next";
import PublicLayout from "@/components/common/public-layout";
import PublicNotices from "@/components/common/public-notices";

export const metadata: Metadata = {
  title: "Notices · MediChannel",
  description: "The latest notices and announcements from Lanka Care Hospital.",
};

export default function NoticesPage() {
  return (
    <PublicLayout>
      <PublicNotices />
    </PublicLayout>
  );
}
