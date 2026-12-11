"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Footer from "@/components/common/footer";
import Navbar from "@/components/common/navbar";
import { Spinner } from "@/components/common/loading-indicator";
import {
  NIC_HINT,
  PASSWORD_HINT,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PHONE_HINT,
  dateOfBirthProblem,
  emailProblem,
  fullNameProblem,
  isValidNic,
  isValidPhone,
  normalizeNic,
  normalizePhone,
  passwordProblem,
} from "@/lib/validation";

type FieldName =
  | "fullName"
  | "nic"
  | "dateOfBirth"
  | "gender"
  | "phone"
  | "address"
  | "email"
  | "password"
  | "confirmPassword";

const EMPTY_FORM: Record<FieldName, string> = {
  fullName: "",
  nic: "",
  dateOfBirth: "",
  gender: "",
  phone: "",
  address: "",
  email: "",
  password: "",
  confirmPassword: "",
};

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>(
    {}
  );
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [profileSetupRequired, setProfileSetupRequired] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  function update(
    event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) {
    const name = event.target.name as FieldName;
    let value = event.target.value;
    if (name === "nic") {
      value = value.replace(/[^0-9VXvx\s-]/g, "").slice(0, 12);
    } else if (name === "phone") {
      value = value.replace(/[^0-9\s-]/g, "").slice(0, 10);
    } else if (name === "dateOfBirth") {
      value = value || "";
    }
    setForm((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => ({ ...current, [name]: undefined }));
  }

  function validate() {
    const next: Partial<Record<FieldName, string>> = {};

    const nameError = fullNameProblem(form.fullName);
    if (nameError) next.fullName = nameError;

    if (!form.nic.trim()) {
      next.nic = "NIC number is required.";
    } else if (!isValidNic(form.nic)) {
      next.nic = `Enter a valid Sri Lankan NIC number. ${NIC_HINT}`;
    }

    const dobError = dateOfBirthProblem(form.dateOfBirth);
    if (dobError) next.dateOfBirth = dobError;

    if (!form.gender) next.gender = "Select your gender.";

    if (!form.phone.trim()) {
      next.phone = "Mobile number is required.";
    } else if (!isValidPhone(form.phone)) {
      next.phone = `Enter a valid mobile number. ${PHONE_HINT}`;
    }

    const emailErr = emailProblem(form.email);
    if (emailErr) next.email = emailErr;

    const passwordErr = passwordProblem(form.password);
    if (passwordErr) next.password = passwordErr;

    if (!form.confirmPassword) {
      next.confirmPassword = "Confirm your password.";
    } else if (form.password !== form.confirmPassword) {
      next.confirmPassword = "Passwords do not match.";
    }

    if (form.address.trim().length > 500) {
      next.address = "Address must not exceed 500 characters.";
    }

    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError("");
    setStatusMessage("");
    setProfileSetupRequired(false);

    if (!validate()) {
      setError("Please correct the highlighted fields.");
      return;
    }

    setStatusMessage("Creating your account...");
    setLoading(true);

    try {
      const nic = normalizeNic(form.nic);
      const phone = normalizePhone(form.phone);

      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          nic,
          dateOfBirth: form.dateOfBirth,
          gender: form.gender,
          phone,
          address: form.address.trim(),
          email: form.email.trim(),
          password: form.password,
          confirmPassword: form.confirmPassword,
        }),
      });
      const data = await response.json();

      if (response.status === 202) {
        setStatusMessage(data.message || "Your account is awaiting activation.");
        return;
      }
      if (response.status === 422 && data.profileCreated === false) {
        setStatusMessage("");
        setError(data.message || "Your patient profile needs to be completed.");
        setProfileSetupRequired(true);
        return;
      }
      if (!response.ok) {
        throw new Error(data.message || "Registration failed.");
      }

      if (data.profileCreated !== true) {
        throw new Error(
          "Registration completed without a confirmed patient profile."
        );
      }
      setStatusMessage(data.message || "Account created.");
      router.push("/appointments");
      router.refresh();
    } catch (err) {
      setStatusMessage("");
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Navbar />
      <main id="main-content" className="register-page">
        <aside className="register-page__aside">
          <div className="register-page__aside-copy">
            <h2>Skip the phone queue.</h2>
            <p>
              Book a doctor, follow your number live and consult online, all in
              one place at Lanka Care Hospital.
            </p>
          </div>
          <p className="register-page__emergency">Emergency? Call 1990</p>
        </aside>

        <section className="register-page__panel">
          <div className="register-page__card">
            <header className="register-page__heading">
              <h1>Create your account</h1>
              <p>Create a free patient account to start booking.</p>
            </header>

            {statusMessage && (
              <p className="register-page__status" role="status">
                {loading && <Spinner small />}
                {statusMessage}
              </p>
            )}
            {error && (
              <p className="register-page__alert" role="alert">
                {error}
              </p>
            )}

            <form className="register-page__form" onSubmit={submit} noValidate>
              <div className="register-page__field">
                <label htmlFor="register-name">Full name</label>
                <input
                  id="register-name"
                  name="fullName"
                  type="text"
                  autoComplete="name"
                  maxLength={200}
                  value={form.fullName}
                  onChange={update}
                  aria-invalid={Boolean(fieldErrors.fullName)}
                  aria-describedby={
                    fieldErrors.fullName ? "register-name-error" : undefined
                  }
                />
                {fieldErrors.fullName && (
                  <p id="register-name-error" className="register-page__error">
                    {fieldErrors.fullName}
                  </p>
                )}
              </div>

              <div className="register-page__row">
                <div className="register-page__field">
                  <label htmlFor="register-nic">NIC</label>
                  <input
                    id="register-nic"
                    name="nic"
                    type="text"
                    autoComplete="off"
                    inputMode="text"
                    maxLength={12}
                    placeholder="199912345678 or 991234567V"
                    value={form.nic}
                    onChange={update}
                    aria-invalid={Boolean(fieldErrors.nic)}
                    aria-describedby={
                      fieldErrors.nic ? "register-nic-error" : "register-nic-hint"
                    }
                  />
                  {fieldErrors.nic ? (
                    <p id="register-nic-error" className="register-page__error">
                      {fieldErrors.nic}
                    </p>
                  ) : (
                    <p id="register-nic-hint" className="register-page__hint">
                      {NIC_HINT}
                    </p>
                  )}
                </div>
                <div className="register-page__field">
                  <label htmlFor="register-dob">Date of birth</label>
                  <input
                    id="register-dob"
                    name="dateOfBirth"
                    type="date"
                    autoComplete="bday"
                    value={form.dateOfBirth}
                    onChange={update}
                    aria-invalid={Boolean(fieldErrors.dateOfBirth)}
                    aria-describedby={
                      fieldErrors.dateOfBirth
                        ? "register-dob-error"
                        : undefined
                    }
                  />
                  {fieldErrors.dateOfBirth && (
                    <p id="register-dob-error" className="register-page__error">
                      {fieldErrors.dateOfBirth}
                    </p>
                  )}
                </div>
              </div>

              <div className="register-page__row">
                <div className="register-page__field">
                  <label htmlFor="register-gender">Gender</label>
                  <select
                    id="register-gender"
                    name="gender"
                    value={form.gender}
                    onChange={update}
                    aria-invalid={Boolean(fieldErrors.gender)}
                    aria-describedby={
                      fieldErrors.gender ? "register-gender-error" : undefined
                    }
                  >
                    <option value="">Choose</option>
                    <option value="FEMALE">Female</option>
                    <option value="MALE">Male</option>
                    <option value="OTHER">Other</option>
                  </select>
                  {fieldErrors.gender && (
                    <p
                      id="register-gender-error"
                      className="register-page__error"
                    >
                      {fieldErrors.gender}
                    </p>
                  )}
                </div>
                <div className="register-page__field">
                  <label htmlFor="register-phone">Phone</label>
                  <input
                    id="register-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    inputMode="tel"
                    maxLength={10}
                    placeholder="07XXXXXXXX"
                    value={form.phone}
                    onChange={update}
                    aria-invalid={Boolean(fieldErrors.phone)}
                    aria-describedby={
                      fieldErrors.phone
                        ? "register-phone-error"
                        : "register-phone-hint"
                    }
                  />
                  {fieldErrors.phone ? (
                    <p id="register-phone-error" className="register-page__error">
                      {fieldErrors.phone}
                    </p>
                  ) : (
                    <p id="register-phone-hint" className="register-page__hint">
                      {PHONE_HINT}
                    </p>
                  )}
                </div>
              </div>

              <div className="register-page__field">
                <label htmlFor="register-address">Home address</label>
                <input
                  id="register-address"
                  name="address"
                  type="text"
                  autoComplete="street-address"
                  maxLength={500}
                  placeholder="Street, town and district"
                  value={form.address}
                  onChange={update}
                  aria-invalid={Boolean(fieldErrors.address)}
                  aria-describedby={
                    fieldErrors.address ? "register-address-error" : undefined
                  }
                />
                {fieldErrors.address ? (
                  <p id="register-address-error" className="register-page__error">
                    {fieldErrors.address}
                  </p>
                ) : (
                  <p className="register-page__hint">Optional.</p>
                )}
              </div>

              <div className="register-page__field">
                <label htmlFor="register-email">Email</label>
                <input
                  id="register-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  value={form.email}
                  onChange={update}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={
                    fieldErrors.email ? "register-email-error" : undefined
                  }
                />
                {fieldErrors.email && (
                  <p id="register-email-error" className="register-page__error">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div className="register-page__field">
                <label htmlFor="register-password">Password</label>
                <div className="register-page__secret">
                  <input
                    id="register-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={PASSWORD_MIN_LENGTH}
                    maxLength={PASSWORD_MAX_LENGTH}
                    value={form.password}
                    onChange={update}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={
                      fieldErrors.password
                        ? "register-password-error"
                        : "register-password-hint"
                    }
                  />
                  <button
                    type="button"
                    className="register-page__reveal"
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((current) => !current)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                {fieldErrors.password ? (
                  <p id="register-password-error" className="register-page__error">
                    {fieldErrors.password}
                  </p>
                ) : (
                  <p id="register-password-hint" className="register-page__hint">
                    {PASSWORD_HINT}
                  </p>
                )}
              </div>

              <div className="register-page__field">
                <label htmlFor="register-password-confirm">Confirm password</label>
                <div className="register-page__secret">
                  <input
                    id="register-password-confirm"
                    name="confirmPassword"
                    type={showConfirm ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={PASSWORD_MIN_LENGTH}
                    maxLength={PASSWORD_MAX_LENGTH}
                    value={form.confirmPassword}
                    onChange={update}
                    aria-invalid={Boolean(fieldErrors.confirmPassword)}
                    aria-describedby={
                      fieldErrors.confirmPassword
                        ? "register-confirm-error"
                        : undefined
                    }
                  />
                  <button
                    type="button"
                    className="register-page__reveal"
                    aria-pressed={showConfirm}
                    onClick={() => setShowConfirm((current) => !current)}
                  >
                    {showConfirm ? "Hide" : "Show"}
                  </button>
                </div>
                {fieldErrors.confirmPassword && (
                  <p id="register-confirm-error" className="register-page__error">
                    {fieldErrors.confirmPassword}
                  </p>
                )}
              </div>

              {profileSetupRequired && (
                <Link
                  className="register-page__link"
                  href="/profile"
                >
                  Continue to patient profile setup
                </Link>
              )}

              <button className="register-page__submit" disabled={loading}>
                {loading ? (
                  <>
                    <Spinner small /> Please wait...
                  </>
                ) : (
                  "Create account"
                )}
              </button>
            </form>

            <p className="register-page__footer">
              Already registered? <Link href="/login">Log in</Link>
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
