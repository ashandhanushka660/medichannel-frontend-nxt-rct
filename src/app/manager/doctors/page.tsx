"use client";

import { useEffect, useState, type FormEvent } from "react";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import Workspace from "@/components/common/workspace";
import SearchableSelect from "@/components/common/searchable-select";
import { apiRequest } from "@/lib/api";
import {
  ROOM_HINT,
  SLMC_HINT,
  isValidRoomNumber,
  isValidSlmc,
  normalizeRoomNumber,
  normalizeSlmc,
} from "@/lib/validation";
import styles from "./doctors.module.css";

type Doctor = {
  doctorId: string;
  firstName: string;
  lastName: string;
  registrationNumber: string;
  qualification: string | null;
  biography: string | null;
  specialisation: string;
  specialisationId: string;
  consultationFee: number | string;
  available: boolean;
  fullProfile: boolean;
};

type DirectoryDoctor = {
  doctorId: string;
  firstName: string;
  lastName: string;
  specialisation: string;
  specialisationId: string;
  consultationFee: number | string;
  available: boolean;
};

type Specialisation = {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
};

type RoomType = "CONSULTATION" | "PROCEDURE" | "OTHER";

type Room = {
  id: string;
  roomNumber: string;
  name: string;
  location: string | null;
  roomType: RoomType;
  capacity: number;
  active: boolean;
};

const emptyDoctorForm = {
  firstName: "",
  lastName: "",
  registrationNumber: "",
  qualification: "",
  biography: "",
  specialisationId: "",
  consultationFee: "0",
};

const emptySpecialisationForm = { name: "", description: "" };
const emptyRoomForm = {
  roomNumber: "",
  name: "",
  location: "",
  roomType: "CONSULTATION" as RoomType,
  capacity: "1",
};

export default function ManagerDoctors() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [specialisations, setSpecialisations] = useState<Specialisation[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [actionKey, setActionKey] = useState("");
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [doctorForm, setDoctorForm] = useState(emptyDoctorForm);
  const [editingSpecialisationId, setEditingSpecialisationId] = useState("");
  const [specialisationForm, setSpecialisationForm] = useState(emptySpecialisationForm);
  const [editingRoomId, setEditingRoomId] = useState("");
  const [roomForm, setRoomForm] = useState(emptyRoomForm);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      apiRequest<Omit<Doctor, "fullProfile">[]>("doctors", { signal: controller.signal }),
      apiRequest<DirectoryDoctor[]>("public/doctors", { signal: controller.signal }),
      apiRequest<Specialisation[]>("specialisations", { signal: controller.signal }),
      apiRequest<Room[]>("rooms", { signal: controller.signal }),
    ])
      .then(([doctorRows, directoryRows, specialisationRows, roomRows]) => {
        if (controller.signal.aborted) return;
        const profiles = new Map(
          (Array.isArray(doctorRows) ? doctorRows : []).map((doctor) => [
            doctor.doctorId,
            doctor,
          ])
        );
        setDoctors(
          (Array.isArray(directoryRows) ? directoryRows : []).map((directoryDoctor) => {
            const profile = profiles.get(directoryDoctor.doctorId);
            return profile
              ? { ...profile, fullProfile: true }
              : {
                  ...directoryDoctor,
                  registrationNumber: "",
                  qualification: null,
                  biography: null,
                  fullProfile: false,
                };
          })
        );
        setSpecialisations(Array.isArray(specialisationRows) ? specialisationRows : []);
        setRooms(Array.isArray(roomRows) ? roomRows : []);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setDoctors([]);
        setSpecialisations([]);
        setRooms([]);
        setError(
          cause instanceof Error
            ? `Could not load management data: ${cause.message}`
            : "Could not load management data."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey]);

  function reload() {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }

  function clearFeedback() {
    setError("");
    setSuccess("");
  }

  function editDoctor(doctor: Doctor) {
    setSelectedDoctorId(doctor.doctorId);
    setDoctorForm({
      firstName: doctor.firstName,
      lastName: doctor.lastName,
      registrationNumber: doctor.registrationNumber,
      qualification: doctor.qualification ?? "",
      biography: doctor.biography ?? "",
      specialisationId: doctor.specialisationId,
      consultationFee: String(doctor.consultationFee),
    });
    clearFeedback();
  }

  async function saveDoctor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedDoctorId) return;
    setActionKey("doctor");
    clearFeedback();

    const registration = normalizeSlmc(doctorForm.registrationNumber);
    if (!isValidSlmc(registration)) {
      setError(`Enter the SLMC registration number. ${SLMC_HINT}`);
      setActionKey("");
      return;
    }
    const fee = Number(doctorForm.consultationFee);
    if (!Number.isFinite(fee) || fee < 0) {
      setError("Consultation fee must be a number of 0 or more.");
      setActionKey("");
      return;
    }

    try {
      await apiRequest(`doctors/${selectedDoctorId}`, {
        method: "PUT",
        body: JSON.stringify({
          firstName: doctorForm.firstName.trim(),
          lastName: doctorForm.lastName.trim(),
          registrationNumber: registration,
          qualification: doctorForm.qualification.trim() || null,
          biography: doctorForm.biography.trim() || null,
          specialisationId: doctorForm.specialisationId,
          consultationFee: fee,
        }),
      });
      setSuccess("Doctor profile updated.");
      reload();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to update the doctor profile.");
    } finally {
      setActionKey("");
    }
  }

  async function toggleDoctorAvailability(doctor: Doctor) {
    setActionKey(`doctor-${doctor.doctorId}`);
    clearFeedback();
    try {
      await apiRequest(`doctors/${doctor.doctorId}/availability`, {
        method: "PATCH",
        body: JSON.stringify({ available: !doctor.available }),
      });
      setSuccess(`Dr. ${doctor.firstName} ${doctor.lastName} is now ${doctor.available ? "unavailable" : "available"}.`);
      reload();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to update doctor availability.");
    } finally {
      setActionKey("");
    }
  }

  function editSpecialisation(item: Specialisation) {
    setEditingSpecialisationId(item.id);
    setSpecialisationForm({
      name: item.name,
      description: item.description ?? "",
    });
    clearFeedback();
  }

  async function saveSpecialisation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionKey("specialisation");
    clearFeedback();
    try {
      await apiRequest(
        editingSpecialisationId
          ? `specialisations/${editingSpecialisationId}`
          : "specialisations",
        {
          method: editingSpecialisationId ? "PUT" : "POST",
          body: JSON.stringify({
            name: specialisationForm.name.trim(),
            description: specialisationForm.description.trim() || null,
          }),
        }
      );
      setSpecialisationForm(emptySpecialisationForm);
      setEditingSpecialisationId("");
      setSuccess("Specialisation saved.");
      reload();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to save the specialisation.");
    } finally {
      setActionKey("");
    }
  }

  function editRoom(room: Room) {
    setEditingRoomId(room.id);
    setRoomForm({
      roomNumber: room.roomNumber,
      name: room.name,
      location: room.location ?? "",
      roomType: room.roomType,
      capacity: String(room.capacity),
    });
    clearFeedback();
  }

  async function saveRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionKey("room");
    clearFeedback();
    try {
      const normalizedRoomNumber = normalizeRoomNumber(roomForm.roomNumber);
      if (!isValidRoomNumber(normalizedRoomNumber)) {
        throw new Error(`Enter a valid room number. ${ROOM_HINT}`);
      }
      await apiRequest(editingRoomId ? `rooms/${editingRoomId}` : "rooms", {
        method: editingRoomId ? "PUT" : "POST",
        body: JSON.stringify({
          roomNumber: normalizedRoomNumber,
          name: roomForm.name.trim(),
          location: roomForm.location.trim() || null,
          roomType: roomForm.roomType,
          capacity: Number(roomForm.capacity),
        }),
      });
      setRoomForm(emptyRoomForm);
      setEditingRoomId("");
      setSuccess("Room saved.");
      reload();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to save the room.");
    } finally {
      setActionKey("");
    }
  }

  async function toggleRoom(room: Room) {
    setActionKey(`room-${room.id}`);
    clearFeedback();
    try {
      await apiRequest(`rooms/${room.id}/${room.active ? "deactivate" : "activate"}`, {
        method: "PATCH",
      });
      setSuccess(`${room.roomNumber} was ${room.active ? "deactivated" : "activated"}.`);
      reload();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to update the room.");
    } finally {
      setActionKey("");
    }
  }

  return (
    <Workspace
      role="manager"
      title="Manage Doctors"
      description="Maintain doctor profiles, specialisations, and physical consultation rooms, including each doctor's public biography."
    >
      <div className={styles.page}>
        <div className={styles.toolbar}>
          <div className={styles.helper}>
            Doctor accounts are created by an administrator; managers maintain their professional profiles and availability.
          </div>
          <button type="button" className={`secondary-button ${styles.refresh}`} onClick={reload}>
            Refresh management data
          </button>
        </div>
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        {success && (
          <p role="status" className={styles.success}>
            {success}
          </p>
        )}
        {loading && (
          <div className={styles.loading}>
            <LoadingIndicator label="Loading doctor and facility data..." />
          </div>
        )}

        {!loading && !error && (
          <>
            <section className={styles.section}>
              <div className={styles.sectionHeading}>
                <div>
                  <span className={styles.eyebrow}>Clinical team</span>
                  <h2>Doctor profiles</h2>
                </div>
                <span className={styles.sectionCount}>{doctors.length} profiles</span>
              </div>
              <div className={styles.summaryGrid}>
                <div><span>Total doctors</span><strong>{doctors.length}</strong></div>
                <div><span>Available</span><strong>{doctors.filter((doctor) => doctor.available).length}</strong></div>
                <div><span>Specialisations</span><strong>{specialisations.length}</strong></div>
                <div><span>Consultation rooms</span><strong>{rooms.length}</strong></div>
              </div>
              <DataStatus
                count={doctors.length}
                noun="doctors"
                className={styles.dataStatus}
                emptyMessage="No doctor profiles were returned by the API."
              />
              {doctors.length > 0 && (
                <div className={styles.tableWrap}>
                  <table className={styles.doctorTable}>
                    <thead>
                      <tr>
                        <th className="py-2 pr-3">Doctor</th>
                        <th className="py-2 pr-3">SLMC registration</th>
                        <th className="py-2 pr-3">Specialisation</th>
                        <th className="py-2 pr-3">Consultation fee</th>
                        <th className="py-2 pr-3">Availability</th>
                        <th className="py-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {doctors.map((doctor) => (
                        <tr key={doctor.doctorId}>
                          <td className={styles.doctorName}>
                            <span className={styles.avatar} aria-hidden="true">
                              {[doctor.firstName, doctor.lastName]
                                .filter(Boolean)
                                .map((name) => name[0])
                                .join("")
                                .toUpperCase()}
                            </span>
                            <span>
                              <strong>Dr. {doctor.firstName} {doctor.lastName}</strong>
                            {doctor.biography && (
                              <span className={styles.biography} title={doctor.biography}>
                                {doctor.biography}
                              </span>
                            )}
                            </span>
                          </td>
                          <td>{doctor.registrationNumber || "Unavailable via profile API"}</td>
                          <td><span className={styles.specialisation}>{doctor.specialisation}</span></td>
                          <td className={styles.fee}>LKR {Number(doctor.consultationFee).toFixed(2)}</td>
                          <td>
                            <span className={`${styles.availability} ${doctor.available ? styles.available : styles.unavailable}`}>
                              <i aria-hidden="true" />{doctor.available ? "Available" : "Unavailable"}
                            </span>
                          </td>
                          <td>
                            <div className={styles.actions}>
                              <button type="button" className={`secondary-button ${styles.actionButton}`} disabled={!doctor.fullProfile} title={!doctor.fullProfile ? "The API only exposes this unavailable doctor's public directory details." : undefined} onClick={() => editDoctor(doctor)}>
                                Edit profile
                              </button>
                              <button
                                type="button"
                                className={`secondary-button ${styles.actionButton}`}
                                disabled={actionKey === `doctor-${doctor.doctorId}`}
                                onClick={() => void toggleDoctorAvailability(doctor)}
                              >
                                {doctor.available ? "Set unavailable" : "Set available"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {selectedDoctorId && (
              <section className={`${styles.section} ${styles.editor}`}>
                <div className={styles.sectionHeading}>
                  <div><span className={styles.eyebrow}>Profile settings</span><h2>Update doctor profile</h2></div>
                </div>
                <form onSubmit={saveDoctor} className="mt-4 grid gap-4 md:grid-cols-2">
                  <label className="text-sm font-medium">
                    First name
                    <input required maxLength={100} value={doctorForm.firstName} onChange={(event) => setDoctorForm({ ...doctorForm, firstName: event.target.value })} className="field mt-1" />
                  </label>
                  <label className="text-sm font-medium">
                    Last name
                    <input required maxLength={100} value={doctorForm.lastName} onChange={(event) => setDoctorForm({ ...doctorForm, lastName: event.target.value })} className="field mt-1" />
                  </label>
                  <label className="text-sm font-medium">
                    SLMC registration number
                    <input
                      required
                      maxLength={13}
                      placeholder="SLMC-12345"
                      title={SLMC_HINT}
                      value={doctorForm.registrationNumber}
                      onChange={(event) => setDoctorForm({ ...doctorForm, registrationNumber: event.target.value })}
                      className="field mt-1"
                    />
                  </label>
                  <label className="text-sm font-medium">
                    Qualification
                    <input maxLength={255} value={doctorForm.qualification} onChange={(event) => setDoctorForm({ ...doctorForm, qualification: event.target.value })} className="field mt-1" />
                  </label>
                  <SearchableSelect
                    label="Specialisation"
                    value={doctorForm.specialisationId}
                    onChange={(nextId) => setDoctorForm({ ...doctorForm, specialisationId: nextId })}
                    searchPlaceholder="Search specialisations…"
                    options={specialisations.map((item) => ({ value: item.id, label: item.name }))}
                  />
                  <label className="text-sm font-medium md:col-span-2">
                    Public biography
                    <textarea
                      className="field mt-1 min-h-24"
                      maxLength={4000}
                      value={doctorForm.biography}
                      onChange={(event) => setDoctorForm({ ...doctorForm, biography: event.target.value })}
                    />
                  </label>
                  <label className="text-sm font-medium">
                    Consultation fee (LKR)
                    <input required type="number" min="0" step="0.01" value={doctorForm.consultationFee} onChange={(event) => setDoctorForm({ ...doctorForm, consultationFee: event.target.value })} className="field mt-1" />
                  </label>
                  <div className="flex gap-2 md:col-span-2">
                    <button className="primary-button" type="submit" disabled={actionKey === "doctor"}>
                      {actionKey === "doctor" ? "Saving…" : "Save profile"}
                    </button>
                    <button type="button" className="secondary-button" onClick={() => setSelectedDoctorId("")}>
                      Cancel
                    </button>
                  </div>
                </form>
              </section>
            )}

            <section className="grid gap-6 xl:grid-cols-2">
              <div className={styles.section}>
                <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>Clinical taxonomy</span><h2>Specialisations</h2></div></div>
                <p className="mt-1 text-xs text-slate-500">
                  The current list endpoint returns active specialisations only; deactivation is not exposed here because inactive items cannot be reloaded for reactivation.
                </p>
                <form onSubmit={saveSpecialisation} className="mt-4 grid gap-3">
                  <label className="text-sm font-medium">
                    Name
                    <input required maxLength={100} value={specialisationForm.name} onChange={(event) => setSpecialisationForm({ ...specialisationForm, name: event.target.value })} className="field mt-1" />
                  </label>
                  <label className="text-sm font-medium">
                    Description
                    <textarea maxLength={500} value={specialisationForm.description} onChange={(event) => setSpecialisationForm({ ...specialisationForm, description: event.target.value })} className="field mt-1 min-h-16" />
                  </label>
                  <div className="flex gap-2">
                    <button className="primary-button" type="submit" disabled={actionKey === "specialisation"}>
                      {actionKey === "specialisation" ? "Saving…" : editingSpecialisationId ? "Update specialisation" : "Add specialisation"}
                    </button>
                    {editingSpecialisationId && (
                      <button type="button" className="secondary-button" onClick={() => { setEditingSpecialisationId(""); setSpecialisationForm(emptySpecialisationForm); }}>
                        Cancel
                      </button>
                    )}
                  </div>
                </form>
                <ul className="mt-4 divide-y">
                  {specialisations.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <span className="text-sm">{item.name}</span>
                      <div className="flex gap-2">
                        <button type="button" className="secondary-button px-2 py-1 text-xs" onClick={() => editSpecialisation(item)}>Edit</button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              <div className={styles.section}>
                <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>Facilities</span><h2>Consultation rooms</h2></div></div>
                <form onSubmit={saveRoom} className="mt-4 grid gap-3 sm:grid-cols-2">
                  <label className="text-sm font-medium">
                    Room number
                    <input required maxLength={4} pattern="R[0-9]{2,3}" title={ROOM_HINT} value={roomForm.roomNumber} onChange={(event) => setRoomForm({ ...roomForm, roomNumber: event.target.value })} className="field mt-1" />
                  </label>
                  <label className="text-sm font-medium">
                    Room name
                    <input required maxLength={100} value={roomForm.name} onChange={(event) => setRoomForm({ ...roomForm, name: event.target.value })} className="field mt-1" />
                  </label>
                  <label className="text-sm font-medium">
                    Location
                    <input maxLength={255} value={roomForm.location} onChange={(event) => setRoomForm({ ...roomForm, location: event.target.value })} className="field mt-1" />
                  </label>
                  <label className="text-sm font-medium">
                    Room type
                    <select value={roomForm.roomType} onChange={(event) => setRoomForm({ ...roomForm, roomType: event.target.value as RoomType })} className="field mt-1">
                      <option value="CONSULTATION">Consultation</option>
                      <option value="PROCEDURE">Procedure</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </label>
                  <label className="text-sm font-medium sm:col-span-2">
                    Capacity
                    <input required type="number" min="1" step="1" value={roomForm.capacity} onChange={(event) => setRoomForm({ ...roomForm, capacity: event.target.value })} className="field mt-1" />
                  </label>
                  <div className="flex gap-2 sm:col-span-2">
                    <button className="primary-button" type="submit" disabled={actionKey === "room"}>
                      {actionKey === "room" ? "Saving…" : editingRoomId ? "Update room" : "Add room"}
                    </button>
                    {editingRoomId && (
                      <button type="button" className="secondary-button" onClick={() => { setEditingRoomId(""); setRoomForm(emptyRoomForm); }}>
                        Cancel
                      </button>
                    )}
                  </div>
                </form>
                <DataStatus count={rooms.length} noun="rooms" className="mt-4 text-sm text-slate-500" emptyMessage="No rooms are configured." />
                <ul className="mt-2 divide-y">
                  {rooms.map((room) => (
                    <li key={room.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <span className="text-sm">
                        {room.roomNumber} · {room.name}
                        <span className="block text-xs text-slate-500">{room.location || "No location"} · {room.roomType} · Capacity {room.capacity} · {room.active ? "Active" : "Inactive"}</span>
                      </span>
                      <div className="flex gap-2">
                        <button type="button" className="secondary-button px-2 py-1 text-xs" onClick={() => editRoom(room)}>Edit</button>
                        <button type="button" className="secondary-button px-2 py-1 text-xs" disabled={actionKey === `room-${room.id}`} onClick={() => void toggleRoom(room)}>{room.active ? "Deactivate" : "Activate"}</button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </>
        )}
      </div>
    </Workspace>
  );
}
