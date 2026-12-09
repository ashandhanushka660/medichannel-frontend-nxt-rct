import type { Metadata } from "next";
import Footer from "@/components/common/footer";
import Navbar from "@/components/common/navbar";
import PublicLanding from "@/components/common/public-landing";

export const metadata: Metadata = {
  title: "Welcome · MediChannel",
  description:
    "Book a visit, follow your queue live, or consult online with Lanka Care Hospital.",
};

export default function Home() {
  return (
    <>
      <Navbar />
      <main id="main-content">
        <PublicLanding />
      </main>
      <Footer />
    </>
  );
}
