"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import PublicLayout from "@/components/common/public-layout";
import { Spinner } from "@/components/common/loading-indicator";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState<RegisterForm>({
    fullName: "",
    nic: "",
    dateOfBirth: "",
    gender: "",
    phone: "",
    email: "",
    address: "",
    password: "",
    confirmPassword: "",
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [profileSetupRequired, setProfileSetupRequired] = useState(false);
  const [loading, setLoading] = useState(false);

  function update(
    event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) {
    const field = event.target.name as keyof RegisterForm;
    setForm((current) => ({ ...current, [field]: event.target.value }));
    if (fieldErrors[field]) {
      setFieldErrors((current) => ({ ...current, [field]: undefined }));
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError("");
    setStatusMessage("Submitting your details to the backend...");
    setProfileSetupRequired(false);

    const validationErrors = validateRegistration(form);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setError("Please fix the highlighted fields before continuing.");
      return;
    }

    setLoading(true);
    try {
      const nic = form.nic.trim().toUpperCase();
      const phone = form.phone.trim().replace(/[\s-]+/g, "");

      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, nic, phone }),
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
        throw new Error("Registration completed without a confirmed patient profile.");
      }
      if (typeof data.token === "string" && data.token) {
        try {
          sessionStorage.setItem("mc_tab_token", data.token);
        } catch {}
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

  const maxDob = dateKeyInColombo();

  return (
    <PublicLayout>
      <div className="mx-auto max-w-2xl card">
        <h1 className="page-title">Create Your Account</h1>
        <p className="mb-6 mt-2 text-sm text-slate-500">
          Register as a patient to book appointments.
        </p>

        <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ["fullName", "Full Name", "text", "e.g. Kasun Perera"],
              ["nic", "NIC Number", "text", "9 digits + V/X or 12 digits"],
              ["dateOfBirth", "Date of Birth", "date", ""],
              ["phone", "Phone Number", "tel", "07XXXXXXXX"],
              ["email", "Email Address", "email", "name@example.com"],
              ["password", "Password", "password", "8+ chars, letter, number, symbol"],
              ["confirmPassword", "Confirm Password", "password", "Re-enter password"],
            ] as const
          ).map(([name, label, type, placeholder]) => (
            <label key={name} className="text-sm font-medium">
              {label}
              <input
                className="field"
                name={name}
                type={type}
                placeholder={placeholder || undefined}
                value={form[name]}
                onChange={update}
                required
                max={name === "dateOfBirth" ? maxDob : undefined}
                minLength={
                  name === "password" || name === "confirmPassword" ? 8 : undefined
                }
                maxLength={
                  name === "password" || name === "confirmPassword" ? 72 : undefined
                }
                aria-invalid={Boolean(fieldErrors[name]) || undefined}
              />
              {fieldErrors[name] && (
                <span className="mt-1 block text-xs font-medium text-red-700" role="alert">
                  {fieldErrors[name]}
                </span>
              )}
            </label>
          ))}

          <label className="text-sm font-medium">
            Gender
            <select
              className="field"
              name="gender"
              value={form.gender}
              onChange={update}
              required
              aria-invalid={Boolean(fieldErrors.gender) || undefined}
            >
              <option value="">Select gender</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </select>
            {fieldErrors.gender && (
              <span className="mt-1 block text-xs font-medium text-red-700" role="alert">
                {fieldErrors.gender}
              </span>
            )}
          </label>

          <label className="text-sm font-medium sm:col-span-2">
            Address
            <input
              className="field"
              name="address"
              maxLength={500}
              placeholder="House no., street, city"
              value={form.address}
              onChange={update}
              required
              aria-invalid={Boolean(fieldErrors.address) || undefined}
            />
            {fieldErrors.address && (
              <span className="mt-1 block text-xs font-medium text-red-700" role="alert">
                {fieldErrors.address}
              </span>
            )}
          </label>

          {statusMessage && (
            <p role="status" className="flex items-center gap-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-800 sm:col-span-2">
              {loading && <Spinner small />}
              {statusMessage}
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 sm:col-span-2">
              {error}
            </p>
          )}
          {profileSetupRequired && (
            <a className="text-sm font-semibold text-blue-700 sm:col-span-2" href="/profile">
              Continue to patient profile setup
            </a>
          )}

          <button className="primary-button sm:col-span-2" disabled={loading}>
            {loading ? (
              <>
                <Spinner small /> Please wait...
              </>
            ) : (
              "Register"
            )}
          </button>
        </form>

        <p className="mt-4 text-xs text-slate-500">
          Public registration creates a CUSTOMER account only. Staff accounts
          must be created by an administrator.
        </p>
      </div>
    </PublicLayout>
  );
}
