import Link from "next/link";

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-footer__grid">
        <div>
          <Link href="/" className="site-footer__brand">
            <span className="site-footer__mark" aria-hidden="true">✚</span>
            <span>MediChannel</span>
          </Link>
          <p>Book a doctor, follow your queue live and consult online, all in one place at Lanka Care Hospital, Colombo.</p>
          <p className="site-footer__emergency">Emergency? Call 1990</p>
        </div>
        <nav aria-label="Patients">
          <h2>Patients</h2>
          <Link href="/doctors">Hospital doctors</Link>
          <Link href="/notices">Notices</Link>
          <Link href="/appointments">My appointments</Link>
          <Link href="/profile">My profile</Link>
          <Link href="/consultation">Consultation window</Link>
        </nav>
        <nav aria-label="Hospital staff">
          <h2>Hospital staff</h2>
          <Link href="/doctor/dashboard">Sessions and appointments</Link>
          <Link href="/manager/dashboard">Manager dashboard</Link>
          <Link href="/admin/dashboard">Administration</Link>
        </nav>
      </div>
      <div className="site-footer__copyright">
        © 2026 MediChannel · IT404050 Full Stack Development
      </div>
    </footer>
  );
}
