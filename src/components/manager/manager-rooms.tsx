"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import Pagination, { usePagination } from "@/components/common/pagination";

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

type RoomForm = {
  roomNumber: string;
  name: string;
  location: string;
  roomType: RoomType;
  capacity: string;
};

const emptyForm: RoomForm = {
  roomNumber: "",
  name: "",
  location: "",
  roomType: "CONSULTATION",
  capacity: "1",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseRooms(value: unknown): Room[] {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned invalid room data.");
  }
  return value.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.roomNumber !== "string" ||
      typeof item.name !== "string" ||
      typeof item.active !== "boolean"
    ) {
      throw new Error("The backend returned an incomplete room record.");
    }
    const roomType: RoomType =
      item.roomType === "PROCEDURE" || item.roomType === "OTHER"
        ? item.roomType
        : "CONSULTATION";
    return {
      id: item.id,
      roomNumber: item.roomNumber,
      name: item.name,
      location: typeof item.location === "string" ? item.location : null,
      roomType,
      capacity:
        typeof item.capacity === "number" && Number.isSafeInteger(item.capacity)
          ? item.capacity
          : 1,
      active: item.active,
    };
  });
}

export default function ManagerRooms() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [form, setForm] = useState<RoomForm>(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actingId, setActingId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    const data = await apiRequest<unknown>("rooms");
    setRooms(parseRooms(data));
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<unknown>("rooms")
      .then(parseRooms)
      .then((rows) => {
        if (active) setRooms(rows);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load consultation rooms.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function saveRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const capacity = Number(form.capacity);
    if (!form.roomNumber.trim() || !form.name.trim()) {
      setError("Room number and room name are required.");
      return;
    }
    if (!Number.isInteger(capacity) || capacity < 1) {
      setError("Room capacity must be at least 1.");
      return;
    }

    setSaving(true);
    try {
      await apiRequest<unknown>(
        editingId ? `rooms/${encodeURIComponent(editingId)}` : "rooms",
        {
          method: editingId ? "PUT" : "POST",
          body: JSON.stringify({
            roomNumber: form.roomNumber.trim(),
            name: form.name.trim(),
            location: form.location.trim() || null,
            roomType: form.roomType,
            capacity,
          }),
        }
      );
      setMessage(editingId ? "Room updated." : "Room created.");
      setEditingId("");
      setForm(emptyForm);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save the room.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(room: Room) {
    setError("");
    setMessage("");
    setActingId(room.id);
    try {
      await apiRequest<unknown>(
        `rooms/${encodeURIComponent(room.id)}/${room.active ? "deactivate" : "activate"}`,
        { method: "PATCH" }
      );
      setMessage(`Room ${room.roomNumber} ${room.active ? "deactivated" : "activated"}.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update room status.");
    } finally {
      setActingId("");
    }
  }

  const visibleRooms = rooms.filter((room) =>
    `${room.roomNumber} ${room.name} ${room.location ?? ""} ${room.roomType}`
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase())
  );
  const roomPage = usePagination(visibleRooms, 10);

  return (
    <div className="space-y-6">
      <section className="card">
        <div className="mb-5">
          <h2 className="text-lg font-bold">{editingId ? "Edit consultation room" : "Add consultation room"}</h2>
          <p className="mt-1 text-sm text-slate-500">Physical channelling sessions require an active room without time overlaps.</p>
        </div>
        {error && <p className="mb-4 text-sm text-red-800" role="alert">{error}</p>}
        {message && <p className="mb-4 text-sm text-green-800" role="status">{message}</p>}
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={saveRoom}>
          <label className="text-sm font-medium">
            Room number
            <input
              className="field"
              maxLength={30}
              required
              value={form.roomNumber}
              onChange={(event) => setForm((current) => ({ ...current, roomNumber: event.target.value }))}
              placeholder="e.g. R-101"
            />
          </label>
          <label className="text-sm font-medium">
            Room name
            <input
              className="field"
              maxLength={100}
              required
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              placeholder="e.g. Cardiology Suite A"
            />
          </label>
          <label className="text-sm font-medium">
            Location
            <input
              className="field"
              maxLength={255}
              value={form.location}
              onChange={(event) => setForm((current) => ({ ...current, location: event.target.value }))}
              placeholder="e.g. Ground Floor, East Wing"
            />
          </label>
          <label className="text-sm font-medium">
            Room type
            <select
              className="field"
              value={form.roomType}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  roomType:
                    event.target.value === "PROCEDURE" || event.target.value === "OTHER"
                      ? event.target.value
                      : "CONSULTATION",
                }))
              }
            >
              <option value="CONSULTATION">Consultation</option>
              <option value="PROCEDURE">Procedure</option>
              <option value="OTHER">Other</option>
            </select>
          </label>
          <label className="text-sm font-medium">
            Capacity
            <input
              className="field"
              type="number"
              min={1}
              step={1}
              required
              value={form.capacity}
              onChange={(event) => setForm((current) => ({ ...current, capacity: event.target.value }))}
            />
          </label>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <button type="submit" className="primary-button" disabled={saving}>
              {saving ? "Saving…" : editingId ? "Save room" : "Create room"}
            </button>
            {editingId && (
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setEditingId("");
                  setForm(emptyForm);
                }}
              >
                Cancel editing
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="card">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Hospital rooms</h2>
            <p className="mt-1 text-sm text-slate-500">Review room assignments, capacity, and availability.</p>
          </div>
          <label className="text-sm font-medium">
            Search rooms
            <input
              className="field min-w-64"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
        </div>

        {loading && <p role="status" className="text-sm text-slate-500">Loading rooms…</p>}
        {!loading && (
          <>
            <div className="overflow-x-auto">
              <table className="workspace-table">
                <thead>
                  <tr>
                    <th>Room</th>
                    <th>Name</th>
                    <th>Location</th>
                    <th>Type</th>
                    <th>Capacity</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {roomPage.pageItems.map((room) => (
                    <tr key={room.id}>
                      <td className="workspace-table__primary">{room.roomNumber}</td>
                      <td>{room.name}</td>
                      <td>{room.location ?? "—"}</td>
                      <td>{room.roomType}</td>
                      <td>{room.capacity}</td>
                      <td>{room.active ? "Active" : "Inactive"}</td>
                      <td>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="secondary-button"
                            onClick={() => {
                              setEditingId(room.id);
                              setForm({
                                roomNumber: room.roomNumber,
                                name: room.name,
                                location: room.location ?? "",
                                roomType: room.roomType,
                                capacity: String(room.capacity),
                              });
                              setMessage("");
                              setError("");
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="secondary-button"
                            disabled={actingId === room.id}
                            onClick={() => void toggleStatus(room)}
                          >
                            {actingId === room.id
                              ? "Updating…"
                              : room.active
                                ? "Deactivate"
                                : "Activate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {visibleRooms.length === 0 && (
              <p className="workspace-empty">No rooms match this search.</p>
            )}
            <Pagination page={roomPage.page} totalPages={roomPage.totalPages} onChange={roomPage.setPage} />
          </>
        )}
      </section>
    </div>
  );
}
