"use client";

import { useEffect, useState, type FormEvent } from "react";
import Workspace from "@/components/common/workspace";
import { LoadingIndicator } from "@/components/common/loading-indicator";
import { AdminMessage, AdminPanel } from "@/components/admin/admin-ui";
import styles from "@/components/admin/admin-ui.module.css";
import { apiRequest } from "@/lib/api";
import {
  ROOM_HINT,
  isValidRoomNumber,
  normalizeRoomNumber,
} from "@/lib/validation";

type RoomType = "CONSULTATION" | "PROCEDURE" | "OTHER";

type Room = {
  id: string;
  roomNumber: string;
  name: string;
  location: string | null;
  roomType: RoomType;
  capacity: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseRooms(value: unknown): Room[] {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned an invalid room list.");
  }
  return value.map((item) => {
    if (!isRecord(item)) {
      throw new Error("The backend returned an invalid room list.");
    }
    const roomType = item.roomType;
    if (
      typeof item.id !== "string" ||
      typeof item.roomNumber !== "string" ||
      typeof item.name !== "string" ||
      (typeof item.location !== "string" && item.location != null) ||
      (roomType !== "CONSULTATION" &&
        roomType !== "PROCEDURE" &&
        roomType !== "OTHER") ||
      typeof item.capacity !== "number" ||
      !Number.isSafeInteger(item.capacity) ||
      item.capacity < 1
    ) {
      throw new Error("The backend returned an invalid room list.");
    }
    return {
      id: item.id,
      roomNumber: item.roomNumber,
      name: item.name,
      location: typeof item.location === "string" ? item.location : null,
      roomType,
      capacity: item.capacity,
    };
  });
}

function errorText(cause: unknown) {
  return cause instanceof Error ? cause.message : "Unable to load consultation rooms.";
}

export default function AdminRoomsPage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [roomNumber, setRoomNumber] = useState("");
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [roomType, setRoomType] = useState<RoomType>("CONSULTATION");
  const [capacity, setCapacity] = useState("1");

  function refreshRooms() {
    setLoading(true);
    setError("");
    setReloadToken((token) => token + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<unknown>("rooms", { signal: controller.signal })
      .then((response) => {
        setRooms(parseRooms(response));
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setRooms([]);
          setError(errorText(cause));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadToken]);

  async function createRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    const normalizedRoomNumber = normalizeRoomNumber(roomNumber);
    if (!isValidRoomNumber(normalizedRoomNumber)) {
      setError(`Enter a valid room number. ${ROOM_HINT}`);
      return;
    }
    const capacityValue = Number(capacity);
    if (!Number.isInteger(capacityValue) || capacityValue < 1 || capacityValue > 100) {
      setError("Room capacity must be a whole number between 1 and 100.");
      return;
    }
    setSubmitting(true);
    try {
      const created = await apiRequest<{ roomNumber?: string }>("rooms", {
        method: "POST",
        body: JSON.stringify({
          roomNumber: normalizedRoomNumber,
          name: name.trim(),
          location: location.trim() || null,
          roomType,
          capacity: capacityValue,
        }),
      });
      setSuccess(
        `Room ${created.roomNumber || normalizedRoomNumber} created successfully.`
      );
      setRoomNumber("");
      setName("");
      setLocation("");
      setRoomType("CONSULTATION");
      setCapacity("1");
      refreshRooms();
    } catch (cause: unknown) {
      setError(
        cause instanceof Error ? cause.message : "Unable to create the room."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Workspace
      role="admin"
      title="Rooms and consultation"
      description="Hospital physical suites and virtual consultation rooms."
    >
      <div className={styles.roomGrid}>
        <AdminPanel
          title="Rooms and consultation"
          description="Hospital physical suites and virtual consultation rooms."
          action={
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={refreshRooms}
              disabled={loading}
            >
              {loading ? "Refreshing…" : "↻ Refresh"}
            </button>
          }
        >
          {error && <AdminMessage tone="error">{error}</AdminMessage>}
          {loading ? (
            <p className="text-sm text-slate-500">
              <LoadingIndicator label="Loading rooms…" />
            </p>
          ) : !error ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Room no.</th>
                    <th>Name</th>
                    <th>Location</th>
                    <th>Type</th>
                    <th>Capacity</th>
                  </tr>
                </thead>
                <tbody>
                  {rooms.map((room) => (
                    <tr key={room.id}>
                      <td><strong>{room.roomNumber}</strong></td>
                      <td>{room.name}</td>
                      <td>{room.location || "Hospital Main Building"}</td>
                      <td>
                        <span className={styles.pill}>
                          {room.roomType === "CONSULTATION"
                            ? "Consultation"
                            : room.roomType === "PROCEDURE"
                              ? "Procedure"
                              : "Other"}
                        </span>
                      </td>
                      <td>{room.capacity}</td>
                    </tr>
                  ))}
                  {rooms.length === 0 && (
                    <tr>
                      <td className={styles.emptyCell} colSpan={5}>
                        No consultation rooms found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : null}
        </AdminPanel>

        <AdminPanel
          title="Create new room"
          description="Add rooms for doctor sessions."
        >
          <div className={styles.stack}>
            {success && <AdminMessage tone="success">{success}</AdminMessage>}
            <form className={styles.stack} onSubmit={createRoom}>
              {error && <AdminMessage tone="error">{error}</AdminMessage>}
              <label className={styles.fieldLabel}>
                Room number / ID
                <input
                  required
                  maxLength={4}
                  pattern="R[0-9]{2,3}"
                  title={ROOM_HINT}
                  value={roomNumber}
                  onChange={(event) => setRoomNumber(event.target.value)}
                />
              </label>
              <label className={styles.fieldLabel}>
                Room name
                <input
                  required
                  maxLength={100}
                  placeholder="e.g. Cardiology Suite A"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className={styles.fieldLabel}>
                Location / Building
                <input
                  maxLength={255}
                  placeholder="e.g. 2nd Floor, West Wing"
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                />
              </label>
              <label className={styles.fieldLabel}>
                Room type
                <select
                  value={roomType}
                  onChange={(event) =>
                    setRoomType(event.target.value as RoomType)
                  }
                >
                  <option value="CONSULTATION">Consultation Suite</option>
                  <option value="PROCEDURE">Procedure Room</option>
                  <option value="OTHER">Other / Telehealth</option>
                </select>
              </label>
              <label className={styles.fieldLabel}>
                Capacity
                <input
                  required
                  type="number"
                  min="1"
                  max="100"
                  step="1"
                  value={capacity}
                  onChange={(event) => setCapacity(event.target.value)}
                />
              </label>
              <button
                type="submit"
                className={`${styles.primaryButton} ${styles.fullWidthButton}`}
                disabled={submitting}
              >
                {submitting ? "Creating room…" : "Create room"}
              </button>
            </form>
          </div>
        </AdminPanel>
      </div>
    </Workspace>
  );
}
