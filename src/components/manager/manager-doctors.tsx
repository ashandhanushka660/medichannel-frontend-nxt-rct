"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import Pagination, { usePagination } from "@/components/common/pagination";
import { dateKeyInColombo } from "@/lib/dates";

type Doctor = {
  doctorId: string;
  firstName: string;
  lastName: string;
  registrationNumber: string;
  qualification: string | null;
  biography: string | null;
  specialisation: string;
  specialisationId: string;
  consultationFee: number | null;
  available: boolean;
};
type Specialisation = { id: string; name: string; description: string | null; active: boolean };
type DoctorForm = {
  email: string;
  firstName: string;
  lastName: string;
  registrationNumber: string;
  qualification: string;
  biography: string;
  specialisationId: string;
  consultationFee: string;
  initialPassword: string;
  confirmPassword: string;
};
type SpecialisationForm = { name: string; description: string };
type CreatedDoctor = {
  userId: string;
  email: string;
  registrationNumber: string;
  accountStatus: string;
  message: string;
};
type AvailabilityBlock = {
  blockId: string;
  doctorId: string;
  doctorName: string;
  specialisation: string;
  startAt: string;
  endAt: string;
};

const emptyForm: DoctorForm = {
  email: "",
  firstName: "",
  lastName: "",
  registrationNumber: "",
  qualification: "",
  biography: "",
  specialisationId: "",
  consultationFee: "0",
  initialPassword: "",
  confirmPassword: "",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseDoctors(value: unknown): Doctor[] {
  if (!Array.isArray(value)) throw new Error("The backend returned invalid doctor data.");
  return value.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.doctorId !== "string" ||
      typeof item.firstName !== "string" ||
      typeof item.lastName !== "string" ||
      typeof item.registrationNumber !== "string" ||
      typeof item.specialisation !== "string" ||
      typeof item.specialisationId !== "string" ||
      typeof item.available !== "boolean"
    ) {
      throw new Error("The backend returned an incomplete doctor profile.");
    }
    return {
      doctorId: item.doctorId,
      firstName: item.firstName,
      lastName: item.lastName,
      registrationNumber: item.registrationNumber,
      qualification: typeof item.qualification === "string" ? item.qualification : null,
      biography: typeof item.biography === "string" ? item.biography : null,
      specialisation: item.specialisation,
      specialisationId: item.specialisationId,
      consultationFee:
        typeof item.consultationFee === "number" &&
        Number.isFinite(item.consultationFee)
          ? item.consultationFee
          : null,
      available: item.available,
    };
  });
}

function parseSpecialisations(value: unknown): Specialisation[] {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned invalid specialisation data.");
  }
  return value.flatMap((item) =>
    isRecord(item) &&
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    item.active !== false
      ? [
          {
            id: item.id,
            name: item.name,
            description: typeof item.description === "string" ? item.description : null,
            active: item.active !== false,
          },
        ]
      : []
  );
}

function parseAvailabilityBlocks(value: unknown): AvailabilityBlock[] {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned invalid availability blocks.");
  }
  return value.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.blockId !== "string" ||
      typeof item.doctorId !== "string" ||
      typeof item.doctorName !== "string" ||
      typeof item.specialisation !== "string" ||
      typeof item.startAt !== "string" ||
      typeof item.endAt !== "string"
    ) {
      throw new Error("The backend returned an incomplete availability block.");
    }
    return {
      blockId: item.blockId,
      doctorId: item.doctorId,
      doctorName: item.doctorName,
      specialisation: item.specialisation,
      startAt: item.startAt,
      endAt: item.endAt,
    };
  });
}

function validatePassword(password: string, confirmation: string) {
  if (
    password.length < 8 ||
    !/[A-Za-z]/.test(password) ||
    !/\d/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    return "The password must contain at least 8 characters, including a letter, a number and a symbol.";
  }
  if (new TextEncoder().encode(password).length > 72) {
    return "The password must not exceed 72 UTF-8 bytes.";
  }
  if (password !== confirmation) return "The password and confirmation do not match.";
  return "";
}

export default function ManagerDoctors() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [availabilityBlocks, setAvailabilityBlocks] = useState<
    AvailabilityBlock[]
  >([]);
  const [blockDoctorId, setBlockDoctorId] = useState("");
  const [blockStartDate, setBlockStartDate] = useState("");
  const [blockStartTime, setBlockStartTime] = useState("");
  const [blockEndDate, setBlockEndDate] = useState("");
  const [blockEndTime, setBlockEndTime] = useState("");
  const [savingBlock, setSavingBlock] = useState(false);
  const [actingBlockId, setActingBlockId] = useState("");
  const [specialisations, setSpecialisations] = useState<Specialisation[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [specForm, setSpecForm] = useState<SpecialisationForm>({ name: "", description: "" });
  const [editingSpecId, setEditingSpecId] = useState("");
  const [savingSpec, setSavingSpec] = useState(false);
  const [actingSpecId, setActingSpecId] = useState("");
  const [search, setSearch] = useState("");
  const [created, setCreated] = useState<CreatedDoctor | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actingDoctorId, setActingDoctorId] = useState("");
  const [activating, setActivating] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    const [doctorData, specialisationData, blockData] = await Promise.all([
      apiRequest<unknown>("doctors"),
      apiRequest<unknown>("specialisations"),
      apiRequest<unknown>("manager/doctor-availability-blocks"),
    ]);
    setDoctors(parseDoctors(doctorData));
    setSpecialisations(parseSpecialisations(specialisationData));
    setAvailabilityBlocks(parseAvailabilityBlocks(blockData));
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<unknown>("doctors").then(parseDoctors),
      apiRequest<unknown>("specialisations").then(parseSpecialisations),
      apiRequest<unknown>("manager/doctor-availability-blocks").then(
        parseAvailabilityBlocks
      ),
    ])
      .then(([doctorRows, specialisationRows, availabilityBlockRows]) => {
        if (!active) return;
        setDoctors(doctorRows);
        setSpecialisations(specialisationRows);
        setAvailabilityBlocks(availabilityBlockRows);
        const currentDate = dateKeyInColombo();
        setBlockStartDate(currentDate);
        setBlockEndDate(currentDate);
        setBlockDoctorId((current) => current || doctorRows[0]?.doctorId || "");
        setForm((current) => ({
          ...current,
          specialisationId: current.specialisationId || specialisationRows[0]?.id || "",
        }));
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load doctor management data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleDoctors = doctors.filter((doctor) =>
    `${doctor.firstName} ${doctor.lastName} ${doctor.specialisation} ${doctor.registrationNumber}`
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase())
  );
  const doctorPage = usePagination(visibleDoctors, 10);

  function updateForm<K extends keyof DoctorForm>(key: K, value: DoctorForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function editDoctor(doctor: Doctor) {
    setEditingId(doctor.doctorId);
    setCreated(null);
    setMessage("");
    setForm({
      ...emptyForm,
      firstName: doctor.firstName,
      lastName: doctor.lastName,
      registrationNumber: doctor.registrationNumber,
      qualification: doctor.qualification ?? "",
      biography: doctor.biography ?? "",
      specialisationId: doctor.specialisationId,
      consultationFee: String(doctor.consultationFee ?? 0),
    });
  }

  async function saveDoctor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setCreated(null);
    const fee = Number(form.consultationFee);
    if (!Number.isFinite(fee) || fee < 0) {
      setError("Enter a non-negative consultation fee.");
      return;
    }
    if (!form.specialisationId) {
      setError("Select a specialisation.");
      return;
    }
    if (!editingId) {
      const passwordError = validatePassword(form.initialPassword, form.confirmPassword);
      if (passwordError) {
        setError(passwordError);
        return;
      }
    }

    setSaving(true);
    try {
      if (editingId) {
        await apiRequest<unknown>(`doctors/${encodeURIComponent(editingId)}`, {
          method: "PUT",
          body: JSON.stringify({
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            registrationNumber: form.registrationNumber.trim(),
            qualification: form.qualification.trim() || null,
            biography: form.biography.trim() || null,
            specialisationId: form.specialisationId,
            consultationFee: fee,
          }),
        });
        setMessage("Doctor profile updated.");
      } else {
        const result = await apiRequest<unknown>("doctors", {
          method: "POST",
          body: JSON.stringify({
            email: form.email.trim(),
            initialPassword: form.initialPassword,
            confirmPassword: form.confirmPassword,
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            registrationNumber: form.registrationNumber.trim(),
            qualification: form.qualification.trim() || null,
            biography: form.biography.trim() || null,
            specialisationId: form.specialisationId,
            consultationFee: fee,
          }),
        });
        if (
          !isRecord(result) ||
          typeof result.userId !== "string" ||
          typeof result.email !== "string" ||
          typeof result.registrationNumber !== "string" ||
          typeof result.accountStatus !== "string" ||
          typeof result.message !== "string"
        ) {
          throw new Error("The backend returned an incomplete doctor account confirmation.");
        }
        setCreated({
          userId: result.userId,
          email: result.email,
          registrationNumber: result.registrationNumber,
          accountStatus: result.accountStatus,
          message: result.message,
        });
        setMessage("Doctor account created.");
      }
      setEditingId("");
      setForm(emptyForm);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save the doctor profile.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAvailability(doctor: Doctor) {
    setError("");
    setMessage("");
    setActingDoctorId(doctor.doctorId);
    try {
      await apiRequest<unknown>(
        `doctors/${encodeURIComponent(doctor.doctorId)}/availability`,
        {
          method: "PATCH",
          body: JSON.stringify({ available: !doctor.available }),
        }
      );
      setMessage(`${doctor.firstName} ${doctor.lastName} availability updated.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update doctor availability.");
    } finally {
      setActingDoctorId("");
    }
  }

  async function createAvailabilityBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (
      !blockDoctorId ||
      !blockStartDate ||
      !blockStartTime ||
      !blockEndDate ||
      !blockEndTime
    ) {
      setError("Choose a doctor, date, and start and end times.");
      return;
    }
    const startAt = `${blockStartDate}T${blockStartTime}:00`;
    const endAt = `${blockEndDate}T${blockEndTime}:00`;
    if (endAt <= startAt) {
      setError("The unavailable end time must be after its start time.");
      return;
    }

    setSavingBlock(true);
    try {
      await apiRequest<AvailabilityBlock>("manager/doctor-availability-blocks", {
        method: "POST",
        body: JSON.stringify({
          doctorId: blockDoctorId,
          startAt,
          endAt,
        }),
      });
      setMessage("Doctor unavailable time added.");
      setBlockStartTime("");
      setBlockEndTime("");
      await refresh();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to add this unavailable time."
      );
    } finally {
      setSavingBlock(false);
    }
  }

  async function removeAvailabilityBlock(block: AvailabilityBlock) {
    setError("");
    setMessage("");
    setActingBlockId(block.blockId);
    try {
      await apiRequest<unknown>(
        `manager/doctor-availability-blocks/${encodeURIComponent(block.blockId)}`,
        { method: "DELETE" }
      );
      setMessage(`${block.doctorName} availability restored.`);
      await refresh();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to restore doctor availability."
      );
    } finally {
      setActingBlockId("");
    }
  }

  async function activateCreatedDoctor() {
    if (!created) return;
    setError("");
    setActivating(true);
    try {
      const result = await apiRequest<unknown>(
        `admin/users/${encodeURIComponent(created.userId)}/activate`,
        { method: "PATCH" }
      );
      if (!isRecord(result) || typeof result.accountStatus !== "string") {
        throw new Error("The backend returned an invalid account status.");
      }
      setCreated({ ...created, accountStatus: result.accountStatus });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to activate the doctor account.");
    } finally {
      setActivating(false);
    }
  }

  async function saveSpecialisation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const name = specForm.name.trim();
    if (!name) {
      setError("Enter a specialisation name.");
      return;
    }
    setSavingSpec(true);
    try {
      await apiRequest<unknown>(
        editingSpecId
          ? `specialisations/${encodeURIComponent(editingSpecId)}`
          : "specialisations",
        {
          method: editingSpecId ? "PUT" : "POST",
          body: JSON.stringify({
            name,
            description: specForm.description.trim() || null,
          }),
        }
      );
      setMessage(editingSpecId ? "Specialisation updated." : "Specialisation created.");
      setEditingSpecId("");
      setSpecForm({ name: "", description: "" });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save specialisation.");
    } finally {
      setSavingSpec(false);
    }
  }

  async function deactivateSpecialisation(spec: Specialisation) {
    setError("");
    setMessage("");
    setActingSpecId(spec.id);
    try {
      await apiRequest<unknown>(
        `specialisations/${encodeURIComponent(spec.id)}/deactivate`,
        { method: "PATCH" }
      );
      setMessage(`${spec.name} deactivated.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to deactivate specialisation.");
    } finally {
      setActingSpecId("");
    }
  }

  return (
    <div className="space-y-6">
      <section className="card">
        <div className="mb-5">
          <h2 className="text-lg font-bold">Doctor unavailable times</h2>
          <p className="mt-1 text-sm text-slate-500">
            Block a doctor for a specific date and time range. All times use
            Asia/Colombo; existing sessions must be rescheduled or cancelled
            before a conflicting block can be added.
          </p>
        </div>
        <form
          className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-6"
          onSubmit={createAvailabilityBlock}
        >
          <label className="text-sm font-medium">
            Doctor
            <select
              className="field"
              value={blockDoctorId}
              onChange={(event) => setBlockDoctorId(event.target.value)}
              required
            >
              <option value="">Select doctor</option>
              {doctors.map((doctor) => (
                <option key={doctor.doctorId} value={doctor.doctorId}>
                  Dr. {doctor.firstName} {doctor.lastName}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Start date
            <input
              className="field"
              type="date"
              min={dateKeyInColombo()}
              value={blockStartDate}
              onChange={(event) => setBlockStartDate(event.target.value)}
              required
            />
          </label>
          <label className="text-sm font-medium">
            Start time (Colombo)
            <input
              className="field"
              type="time"
              value={blockStartTime}
              onChange={(event) => setBlockStartTime(event.target.value)}
              required
            />
          </label>
          <label className="text-sm font-medium">
            End date
            <input
              className="field"
              type="date"
              min={dateKeyInColombo()}
              value={blockEndDate}
              onChange={(event) => setBlockEndDate(event.target.value)}
              required
            />
          </label>
          <label className="text-sm font-medium">
            End time (Colombo)
            <input
              className="field"
              type="time"
              value={blockEndTime}
              onChange={(event) => setBlockEndTime(event.target.value)}
              required
            />
          </label>
          <div className="flex items-end">
            <button
              className="primary-button w-full"
              type="submit"
              disabled={savingBlock || doctors.length === 0}
            >
              {savingBlock ? "Saving…" : "Block time"}
            </button>
          </div>
        </form>

        {availabilityBlocks.length === 0 ? (
          <p className="workspace-empty">No upcoming doctor time blocks.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="workspace-table">
              <thead>
                <tr>
                  <th>Doctor</th>
                  <th>Specialisation</th>
                  <th>Unavailable from</th>
                  <th>Unavailable until</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {availabilityBlocks.map((block) => (
                  <tr key={block.blockId}>
                    <td>{block.doctorName}</td>
                    <td>{block.specialisation}</td>
                    <td>{block.startAt.replace("T", " ")}</td>
                    <td>{block.endAt.replace("T", " ")}</td>
                    <td>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={actingBlockId === block.blockId}
                        onClick={() => void removeAvailabilityBlock(block)}
                      >
                        {actingBlockId === block.blockId
                          ? "Restoring…"
                          : "Restore availability"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="mb-5">
          <h2 className="text-lg font-bold">{editingId ? "Edit doctor profile" : "Create a doctor account"}</h2>
          <p className="mt-1 text-sm text-slate-500">Doctor profiles and availability are managed through the Spring Boot API.</p>
        </div>
        {error && <p className="mb-4 text-sm text-red-800" role="alert">{error}</p>}
        {message && <p className="mb-4 text-sm text-green-800" role="status">{message}</p>}
        {created && (
          <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-900">
            <p className="font-semibold">Doctor account created</p>
            <p>{created.message} · {created.email} · {created.registrationNumber}</p>
            <p>Account status: <strong>{created.accountStatus}</strong></p>
            {created.accountStatus === "PENDING" && (
              <button type="button" className="primary-button mt-3" disabled={activating} onClick={() => void activateCreatedDoctor()}>
                {activating ? "Activating…" : "Activate account"}
              </button>
            )}
          </div>
        )}
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={saveDoctor}>
          {!editingId && (
            <label className="text-sm font-medium">Email address
              <input className="field" type="email" autoComplete="email" maxLength={254} required value={form.email} onChange={(event) => updateForm("email", event.target.value)} />
            </label>
          )}
          <label className="text-sm font-medium">First name
            <input className="field" maxLength={100} required value={form.firstName} onChange={(event) => updateForm("firstName", event.target.value)} />
          </label>
          <label className="text-sm font-medium">Last name
            <input className="field" maxLength={100} required value={form.lastName} onChange={(event) => updateForm("lastName", event.target.value)} />
          </label>
          <label className="text-sm font-medium">Medical registration number
            <input className="field" maxLength={100} required value={form.registrationNumber} onChange={(event) => updateForm("registrationNumber", event.target.value)} />
          </label>
          <label className="text-sm font-medium">Qualification
            <input className="field" maxLength={255} value={form.qualification} onChange={(event) => updateForm("qualification", event.target.value)} />
          </label>
          <label className="text-sm font-medium">Specialisation
            <select className="field" required value={form.specialisationId} onChange={(event) => updateForm("specialisationId", event.target.value)}>
              <option value="">Select specialisation</option>
              {specialisations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">Consultation fee (LKR)
            <input className="field" type="number" min={0} step="0.01" required value={form.consultationFee} onChange={(event) => updateForm("consultationFee", event.target.value)} />
          </label>
          <label className="text-sm font-medium sm:col-span-2">Biography
            <textarea className="field min-h-24" maxLength={1000} value={form.biography} onChange={(event) => updateForm("biography", event.target.value)} placeholder="Clinical interests, hospital experience, and languages spoken" />
          </label>
          {!editingId && (
            <>
              <label className="text-sm font-medium">Initial password
                <input className="field" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={form.initialPassword} onChange={(event) => updateForm("initialPassword", event.target.value)} />
              </label>
              <label className="text-sm font-medium">Confirm password
                <input className="field" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={form.confirmPassword} onChange={(event) => updateForm("confirmPassword", event.target.value)} />
              </label>
            </>
          )}
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <button type="submit" className="primary-button" disabled={saving || specialisations.length === 0}>
              {saving ? "Saving…" : editingId ? "Save profile" : "Create doctor"}
            </button>
            {editingId && <button type="button" className="secondary-button" onClick={() => { setEditingId(""); setForm(emptyForm); }}>Cancel editing</button>}
          </div>
        </form>
      </section>

      <section className="card">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Doctor directory</h2>
            <p className="mt-1 text-sm text-slate-500">Search and update doctor profiles and availability.</p>
          </div>
          <label className="text-sm font-medium">Search
            <input className="field min-w-64" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
        </div>
        {loading && <p role="status" className="text-sm text-slate-500">Loading doctors…</p>}
        {!loading && (
          <>
            <div className="overflow-x-auto">
              <table className="workspace-table">
                <thead><tr><th>Doctor</th><th>Registration</th><th>Specialisation</th><th>Qualification</th><th>Fee</th><th>Availability</th><th>Actions</th></tr></thead>
                <tbody>
                  {doctorPage.pageItems.map((doctor) => (
                    <tr key={doctor.doctorId}>
                      <td>{doctor.firstName} {doctor.lastName}</td>
                      <td>{doctor.registrationNumber}</td>
                      <td>{doctor.specialisation}</td>
                      <td>{doctor.qualification ?? "—"}</td>
                      <td>{doctor.consultationFee === null ? "—" : `LKR ${doctor.consultationFee.toFixed(2)}`}</td>
                      <td>{doctor.available ? "Available" : "Unavailable"}</td>
                      <td>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" className="secondary-button" onClick={() => editDoctor(doctor)}>Edit</button>
                          <button type="button" className="secondary-button" disabled={actingDoctorId === doctor.doctorId} onClick={() => void toggleAvailability(doctor)}>
                            {actingDoctorId === doctor.doctorId ? "Updating…" : doctor.available ? "Mark unavailable" : "Mark available"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {visibleDoctors.length === 0 && <p className="workspace-empty">No doctors match this search.</p>}
            <Pagination page={doctorPage.page} totalPages={doctorPage.totalPages} onChange={doctorPage.setPage} />
          </>
        )}
      </section>

      <section className="card">
        <div className="mb-5">
          <h2 className="text-lg font-bold">Specialisations</h2>
          <p className="mt-1 text-sm text-slate-500">Create, update, or deactivate medical specialisations for the hospital directory.</p>
        </div>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={saveSpecialisation}>
          <label className="text-sm font-medium">Specialisation name
            <input
              className="field"
              maxLength={100}
              required
              value={specForm.name}
              onChange={(event) => setSpecForm((current) => ({ ...current, name: event.target.value }))}
              placeholder="e.g. Dermatology"
            />
          </label>
          <label className="text-sm font-medium">Description
            <input
              className="field"
              maxLength={500}
              value={specForm.description}
              onChange={(event) => setSpecForm((current) => ({ ...current, description: event.target.value }))}
              placeholder="Short summary for patients"
            />
          </label>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <button type="submit" className="primary-button" disabled={savingSpec}>
              {savingSpec ? "Saving…" : editingSpecId ? "Update specialisation" : "Add specialisation"}
            </button>
            {editingSpecId && (
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setEditingSpecId("");
                  setSpecForm({ name: "", description: "" });
                }}
              >
                Cancel editing
              </button>
            )}
          </div>
        </form>

        <div className="mt-6 overflow-x-auto">
          <table className="workspace-table">
            <thead>
              <tr>
                <th>Specialisation</th>
                <th>Description</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {specialisations.map((spec) => (
                <tr key={spec.id}>
                  <td className="workspace-table__primary">{spec.name}</td>
                  <td>{spec.description ?? "—"}</td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => {
                          setEditingSpecId(spec.id);
                          setSpecForm({
                            name: spec.name,
                            description: spec.description ?? "",
                          });
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={actingSpecId === spec.id}
                        onClick={() => void deactivateSpecialisation(spec)}
                      >
                        {actingSpecId === spec.id ? "Deactivating…" : "Deactivate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {specialisations.length === 0 && (
            <p className="workspace-empty">No active specialisations found.</p>
          )}
        </div>
      </section>
    </div>
  );
}
