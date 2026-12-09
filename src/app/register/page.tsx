"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import PublicLayout from "@/components/common/public-layout";
import { dateKeyInColombo } from "@/lib/dates";

type RegisterForm = {
  fullName: string;
  nic: string;
  dateOfBirth: string;
  gender: string;
  phone: string;
  email: string;
  address: string;
  password: string;
  confirmPassword: string;
};

type FieldErrors = Partial<Record<keyof RegisterForm, string>>;

function validateRegistration(form: RegisterForm): FieldErrors {
  const errors: FieldErrors = {};
  const parts = form.fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) {
    errors.fullName = "Enter your full name (first and last name).";
  }

  const nic = form.nic.trim().toUpperCase();
  if (!/^(?:\d{9}[VX]|\d{12})$/.test(nic)) {
    errors.nic = "Enter a valid Sri Lankan NIC (9 digits + V/X, or 12 digits).";
  }

  if (!form.dateOfBirth) {
    errors.dateOfBirth = "Date of birth is required.";
  } else if (form.dateOfBirth >= dateKeyInColombo()) {
    errors.dateOfBirth = "Date of birth must be in the past.";
  }

  if (!["MALE", "FEMALE", "OTHER"].includes(form.gender)) {
    errors.gender = "Select your gender.";
  }

  const phone = form.phone.trim().replace(/[\s-]+/g, "");
  if (!/^07\d{8}$/.test(phone)) {
    errors.phone = "Enter a valid Sri Lankan mobile number (07XXXXXXXX).";
  }

  const email = form.email.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = "Enter a valid email address.";
  }

  const address = form.address.trim();
  if (!address) {
    errors.address = "Postal address is required.";
  } else if (address.length > 500) {
    errors.address = "Address must not exceed 500 characters.";
  }

  const password = form.password;
  if (
    password.length < 8 ||
    !/[A-Za-z]/.test(password) ||
    !/\d/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    errors.password =
      "Use at least 8 characters with a letter, a number, and a symbol.";
  } else if (new TextEncoder().encode(password).length > 72) {
    errors.password = "Password must not exceed 72 UTF-8 bytes.";
  }

  if (form.confirmPassword !== password) {
    errors.confirmPassword = "Passwords do not match.";
  }

  return errors;
}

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
    setError("");
    setStatusMessage("");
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
      router.push("/appointments");
      router.refresh();
    } catch (err) {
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
            <p role="status" className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800 sm:col-span-2">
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
            {loading ? "Creating account..." : "Register"}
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
