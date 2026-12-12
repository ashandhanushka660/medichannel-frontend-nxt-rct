"use client";

import { useEffect, useState, type FormEvent } from "react";
import Workspace from "@/components/common/workspace";
import {
  LoadingIndicator,
  Spinner,
} from "@/components/common/loading-indicator";
import { ApiError, apiRequest } from "@/lib/api";
import {
  NIC_HINT,
  PHONE_HINT,
  isValidNic,
  isValidPhone,
  normalizeNic,
  normalizePhone,
} from "@/lib/validation";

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

function genderValue(value: string | null) {
  const normalized = (value ?? "").toUpperCase();
  return normalized === "MALE" || normalized === "FEMALE" || normalized === "OTHER"
    ? normalized
    : "";
}

const emptyForm: ProfileForm = {
  firstName: "",
  lastName: "",
  phone: "",
  nic: "",
  dateOfBirth: "",
  gender: "",
  address: "",
};

export default function ProfilePage() {
  const [form, setForm] = useState(emptyForm);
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
          gender: genderValue(profile.gender),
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
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const nic = normalizeNic(form.nic);
    const phone = normalizePhone(form.phone);

    if (nic && !isValidNic(nic)) {
      setError(`Enter a valid Sri Lankan NIC number. ${NIC_HINT}`);
      return;
    }
    if (phone && !isValidPhone(phone)) {
      setError(`Enter a valid mobile number. ${PHONE_HINT}`);
      return;
    }
    if (form.address.trim().length > 500) {
      setError("Address must not exceed 500 characters.");
      return;
    }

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
      <section className="profile-card">
        <div className="profile-card__heading">
          <span className="profile-card__icon" aria-hidden="true">✦</span>
          <div>
            <p className="profile-card__eyebrow">Patient profile</p>
            <h2>
              {hasProfile ? "Personal information" : "Complete your profile"}
            </h2>
            <p className="profile-card__description">
              {hasProfile
                ? "Keep your details up to date for smoother appointments and consultations."
                : "Your account is registered. Add your details to start booking appointments."}
            </p>
          </div>
        </div>

        {loading ? (
          <p className="mt-4">
            <LoadingIndicator label="Loading your profile..." />
          </p>
        ) : (
          <form onSubmit={saveProfile} className="profile-form">
            <label className="profile-field">
              First name
              <input className="field" name="firstName" value={form.firstName} onChange={update} required />
            </label>
            <label className="profile-field">
              Last name
              <input className="field" name="lastName" value={form.lastName} onChange={update} required />
            </label>
            <label className="profile-field">
              Phone number
              <input
                className="field"
                name="phone"
                type="tel"
                inputMode="tel"
                maxLength={10}
                placeholder="07XXXXXXXX"
                value={form.phone}
                onChange={update}
              />
            </label>
            <label className="profile-field">
              Sri Lankan NIC
              <input
                className="field"
                name="nic"
                inputMode="text"
                maxLength={12}
                placeholder="199912345678 or 991234567V"
                value={form.nic}
                onChange={update}
              />
            </label>
            <label className="profile-field">
              Date of birth
              <input className="field" name="dateOfBirth" type="date" value={form.dateOfBirth} onChange={update} />
            </label>
            <label className="profile-field">
              Gender
              <select className="field" name="gender" value={form.gender} onChange={update}>
                <option value="">Choose</option>
                <option value="FEMALE">Female</option>
                <option value="MALE">Male</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            <label className="profile-field profile-form__wide">
              Home address
              <input className="field" name="address" value={form.address} onChange={update} maxLength={500} />
            </label>
            {error && <p role="alert" className="profile-feedback profile-feedback--error profile-form__wide">{error}</p>}
            {message && <p role="status" className="profile-feedback profile-feedback--success profile-form__wide">{message}</p>}
            <button className="primary-button profile-submit profile-form__wide" disabled={saving}>
              {saving ? (
                <>
                  <Spinner small /> Saving profile...
                </>
              ) : hasProfile ? (
                "Save changes"
              ) : (
                "Create patient profile"
              )}
            </button>
          </form>
        )}
      </section>
    </Workspace>
  );
}
