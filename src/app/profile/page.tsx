"use client";

import { useEffect, useState, type FormEvent } from "react";
import Workspace from "@/components/common/workspace";
import { ApiError, apiRequest } from "@/lib/api";
import { dateKeyInColombo } from "@/lib/dates";

type PatientProfile = {
  patientId: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  nic: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
};

type ProfileForm = {
  firstName: string;
  lastName: string;
  phone: string;
  nic: string;
  dateOfBirth: string;
  gender: string;
  address: string;
};

type ProfileErrors = Partial<Record<keyof ProfileForm, string>>;

const emptyForm: ProfileForm = {
  firstName: "",
  lastName: "",
  phone: "",
  nic: "",
  dateOfBirth: "",
  gender: "",
  address: "",
};

function normalizeGender(value: string | null): string {
  if (!value) return "";
  const upper = value.trim().toUpperCase();
  if (upper === "MALE" || upper === "FEMALE" || upper === "OTHER") return upper;
  return "";
}

function validateProfile(form: ProfileForm): ProfileErrors {
  const errors: ProfileErrors = {};
  if (!form.firstName.trim()) {
    errors.firstName = "First name is required.";
  }
  if (!form.lastName.trim()) {
    errors.lastName = "Last name is required.";
  }
  const phone = form.phone.trim().replace(/[\s-]+/g, "");
  if (phone && !/^07\d{8}$/.test(phone)) {
    errors.phone = "Enter a valid Sri Lankan mobile number (07XXXXXXXX).";
  }
  const nic = form.nic.trim().toUpperCase();
  if (nic && !/^(?:\d{9}[VX]|\d{12})$/.test(nic)) {
    errors.nic = "Enter a valid Sri Lankan NIC (9 digits + V/X or 12 digits).";
  }
  if (form.dateOfBirth && form.dateOfBirth >= dateKeyInColombo()) {
    errors.dateOfBirth = "Date of birth must be in the past.";
  }
  if (form.address.trim().length > 500) {
    errors.address = "Address must not exceed 500 characters.";
  }
  return errors;
}

export default function ProfilePage() {
  const [form, setForm] = useState(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<ProfileErrors>({});
  const [hasProfile, setHasProfile] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest<PatientProfile>("patients/me")
      .then((profile) => {
        if (!active) return;
        setHasProfile(true);
        setForm({
          firstName: profile.firstName,
          lastName: profile.lastName,
          phone: profile.phone ?? "",
          nic: profile.nic ?? "",
          dateOfBirth: profile.dateOfBirth ?? "",
          gender: normalizeGender(profile.gender),
          address: profile.address ?? "",
        });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof ApiError && cause.status === 404) {
          setHasProfile(false);
          return;
        }
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to load your patient profile."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  function update(event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
    const field = event.target.name as keyof ProfileForm;
    setForm((current) => ({ ...current, [field]: event.target.value }));
    if (fieldErrors[field]) {
      setFieldErrors((current) => ({ ...current, [field]: undefined }));
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const errors = validateProfile(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError("Please correct the highlighted profile fields.");
      return;
    }

    const nic = form.nic.trim().toUpperCase();
    const phone = form.phone.trim().replace(/[\s-]+/g, "");

    const body = {
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      phone: phone || null,
      nic: nic || null,
      dateOfBirth: form.dateOfBirth || null,
      gender: form.gender || null,
      address: form.address.trim() || null,
    };

    setSaving(true);
    try {
      await apiRequest<PatientProfile>("patients/me", {
        method: hasProfile ? "PUT" : "POST",
        body: JSON.stringify(body),
      });
      setHasProfile(true);
      setMessage(
        hasProfile
          ? "Your patient profile has been updated."
          : "Your patient profile was created."
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to save your profile."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Workspace
      role="patient"
      title="My Profile"
      description="View and update your patient information."
    >
      <section className="card profile-card" aria-labelledby="profile-card-title">
        <div className="profile-card__intro">
          <div>
            <h2 id="profile-card-title">
              {hasProfile ? "Personal Information" : "Complete Your Patient Profile"}
            </h2>
            <p>
              {hasProfile
                ? "Your details are encrypted at rest and used for your appointments."
                : "Your account is registered, but profile setup is still required."}
            </p>
          </div>
          <span className="profile-card__privacy">Private patient information</span>
        </div>

        {loading ? (
          <p role="status" className="profile-card__loading">Loading your profile...</p>
        ) : (
          <form onSubmit={saveProfile} noValidate className="profile-card__form">
            <label className="profile-card__field">
              First name
              <input className="field" name="firstName" value={form.firstName} onChange={update} required aria-invalid={Boolean(fieldErrors.firstName) || undefined} />
              {fieldErrors.firstName && <span className="mt-1 block text-xs text-red-700" role="alert">{fieldErrors.firstName}</span>}
            </label>
            <label className="profile-card__field">
              Last name
              <input className="field" name="lastName" value={form.lastName} onChange={update} required aria-invalid={Boolean(fieldErrors.lastName) || undefined} />
              {fieldErrors.lastName && <span className="mt-1 block text-xs text-red-700" role="alert">{fieldErrors.lastName}</span>}
            </label>
            <label className="profile-card__field">
              Phone number
              <input className="field" name="phone" type="tel" placeholder="07XXXXXXXX" value={form.phone} onChange={update} aria-invalid={Boolean(fieldErrors.phone) || undefined} />
              {fieldErrors.phone && <span className="mt-1 block text-xs text-red-700" role="alert">{fieldErrors.phone}</span>}
            </label>
            <label className="profile-card__field">
              Sri Lankan NIC
              <input className="field" name="nic" value={form.nic} onChange={update} maxLength={20} aria-invalid={Boolean(fieldErrors.nic) || undefined} />
              {fieldErrors.nic && <span className="mt-1 block text-xs text-red-700" role="alert">{fieldErrors.nic}</span>}
            </label>
            <label className="profile-card__field">
              Date of birth
              <input className="field" name="dateOfBirth" type="date" max={dateKeyInColombo()} value={form.dateOfBirth} onChange={update} aria-invalid={Boolean(fieldErrors.dateOfBirth) || undefined} />
              {fieldErrors.dateOfBirth && <span className="mt-1 block text-xs text-red-700" role="alert">{fieldErrors.dateOfBirth}</span>}
            </label>
            <label className="profile-card__field">
              Gender
              <select className="field" name="gender" value={form.gender} onChange={update}>
                <option value="">Choose</option>
                <option value="FEMALE">Female</option>
                <option value="MALE">Male</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            <label className="profile-card__field profile-card__field--wide">
              Home address
              <input className="field" name="address" value={form.address} onChange={update} maxLength={500} aria-invalid={Boolean(fieldErrors.address) || undefined} />
              {fieldErrors.address && <span className="mt-1 block text-xs text-red-700" role="alert">{fieldErrors.address}</span>}
            </label>
            {error && <p role="alert" className="profile-card__feedback profile-card__feedback--error">{error}</p>}
            {message && <p role="status" className="profile-card__feedback profile-card__feedback--success">{message}</p>}
            <button className="primary-button profile-card__submit" disabled={saving}>
              {saving
                ? "Saving profile..."
                : hasProfile
                  ? "Save changes"
                  : "Create patient profile"}
            </button>
          </form>
        )}
      </section>
    </Workspace>
  );
}
