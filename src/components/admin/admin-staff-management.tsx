"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import Pagination, { usePagination } from "@/components/common/pagination";

type StaffUser = {
  userId: string;
  email: string;
  role: string;
  accountStatus: string;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
};
type ManagerForm = { email: string; password: string; confirmPassword: string };
type ResetForm = { user: StaffUser; password: string; confirmation: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseUsers(value: unknown): StaffUser[] {
  if (!Array.isArray(value)) throw new Error("The backend returned invalid staff-account data.");
  return value.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.userId !== "string" ||
      typeof item.email !== "string" ||
      typeof item.role !== "string" ||
      typeof item.accountStatus !== "string" ||
      typeof item.failedLoginAttempts !== "number" ||
      typeof item.createdAt !== "string"
    ) {
      throw new Error("The backend returned an incomplete staff account.");
    }
    return {
      userId: item.userId,
      email: item.email,
      role: item.role,
      accountStatus: item.accountStatus,
      failedLoginAttempts: item.failedLoginAttempts,
      lockedUntil: typeof item.lockedUntil === "string" ? item.lockedUntil : null,
      lastLoginAt: typeof item.lastLoginAt === "string" ? item.lastLoginAt : null,
      createdAt: item.createdAt,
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
    return "Password must contain at least 8 characters, including a letter, a number and a symbol.";
  }
  if (new TextEncoder().encode(password).length > 72) {
    return "Password must not exceed 72 UTF-8 bytes.";
  }
  if (password !== confirmation) return "Passwords do not match.";
  return "";
}

function formatDate(value: string | null) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function AdminStaffManagement() {
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [search, setSearch] = useState("");
  const [managerForm, setManagerForm] = useState<ManagerForm>({
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [resetForm, setResetForm] = useState<ResetForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingManager, setSavingManager] = useState(false);
  const [actingUserId, setActingUserId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const fetchUsers = useCallback(async (role: string) => {
    const query = role ? `?role=${encodeURIComponent(role)}` : "";
    return parseUsers(await apiRequest<unknown>(`admin/users${query}`));
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && isRecord(data) && isRecord(data.user) && typeof data.user.userId === "string") {
          setCurrentUserId(data.user.userId);
        }
      })
      .catch(() => {});
    fetchUsers(roleFilter)
      .then((rows) => {
        if (active) {
          setUsers(rows);
          setError("");
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load staff accounts.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchUsers, roleFilter]);

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      setUsers(await fetchUsers(roleFilter));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to refresh staff accounts.");
    } finally {
      setLoading(false);
    }
  }

  async function createManager(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const passwordError = validatePassword(managerForm.password, managerForm.confirmPassword);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    setSavingManager(true);
    try {
      await apiRequest<unknown>("admin/managers", {
        method: "POST",
        body: JSON.stringify({
          email: managerForm.email.trim(),
          password: managerForm.password,
          confirmPassword: managerForm.confirmPassword,
        }),
      });
      setManagerForm({ email: "", password: "", confirmPassword: "" });
      setMessage("Manager account created.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create the manager account.");
    } finally {
      setSavingManager(false);
    }
  }

  async function changeStatus(
    user: StaffUser,
    action: "activate" | "suspend" | "disable" | "unlock"
  ) {
    setError("");
    setMessage("");
    setActingUserId(user.userId);
    try {
      await apiRequest<unknown>(
        `admin/users/${encodeURIComponent(user.userId)}/${action}`,
        { method: "PATCH" }
      );
      const completedAction = {
        activate: "activated",
        suspend: "suspended",
        disable: "deactivated",
        unlock: "unlocked",
      }[action];
      setMessage(`${user.email} account ${completedAction}.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update this account.");
    } finally {
      setActingUserId("");
    }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetForm) return;
    setError("");
    setMessage("");
    const passwordError = validatePassword(resetForm.password, resetForm.confirmation);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    setActingUserId(resetForm.user.userId);
    try {
      await apiRequest<unknown>(
        `admin/users/${encodeURIComponent(resetForm.user.userId)}/reset-password`,
        {
          method: "POST",
          body: JSON.stringify({
            newPassword: resetForm.password,
            confirmPassword: resetForm.confirmation,
          }),
        }
      );
      setMessage(`Password reset for ${resetForm.user.email}.`);
      setResetForm(null);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to reset this password.");
    } finally {
      setActingUserId("");
    }
  }

  const visibleUsers = users.filter((user) =>
    `${user.email} ${user.role} ${user.accountStatus}`
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase())
  );
  const userPage = usePagination(visibleUsers, 10);

  return (
    <div className="space-y-6">
      {resetForm && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="reset-staff-password-title">
          <form className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-2xl" onSubmit={resetPassword}>
            <div>
              <h2 id="reset-staff-password-title" className="text-xl font-bold">Reset staff password</h2>
              <p className="mt-1 text-sm text-slate-600">{resetForm.user.email}</p>
            </div>
            <label className="block text-sm font-medium">Temporary password
              <input className="field" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={resetForm.password} onChange={(event) => setResetForm((current) => current ? { ...current, password: event.target.value } : current)} />
            </label>
            <label className="block text-sm font-medium">Confirm password
              <input className="field" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={resetForm.confirmation} onChange={(event) => setResetForm((current) => current ? { ...current, confirmation: event.target.value } : current)} />
            </label>
            {error && <p className="text-sm text-red-800" role="alert">{error}</p>}
            <div className="flex justify-end gap-3">
              <button type="button" className="secondary-button" disabled={actingUserId === resetForm.user.userId} onClick={() => setResetForm(null)}>Cancel</button>
              <button type="submit" className="primary-button" disabled={actingUserId === resetForm.user.userId}>{actingUserId === resetForm.user.userId ? "Resetting…" : "Reset password"}</button>
            </div>
          </form>
        </div>
      )}

      <section className="card">
        <h2 className="text-lg font-bold">Create a manager account</h2>
        <p className="mt-1 text-sm text-slate-500">The backend hashes the password and applies the manager role.</p>
        <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={createManager}>
          <label className="text-sm font-medium">Email
            <input className="field" type="email" autoComplete="email" maxLength={254} required value={managerForm.email} onChange={(event) => setManagerForm((current) => ({ ...current, email: event.target.value }))} />
          </label>
          <div className="hidden sm:block" />
          <label className="text-sm font-medium">Password
            <input className="field" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={managerForm.password} onChange={(event) => setManagerForm((current) => ({ ...current, password: event.target.value }))} />
          </label>
          <label className="text-sm font-medium">Confirm password
            <input className="field" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={managerForm.confirmPassword} onChange={(event) => setManagerForm((current) => ({ ...current, confirmPassword: event.target.value }))} />
          </label>
          <button type="submit" className="primary-button sm:col-span-2" disabled={savingManager}>{savingManager ? "Creating…" : "Create manager"}</button>
        </form>
      </section>

      <section className="card">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Staff directory</h2>
            <p className="mt-1 text-sm text-slate-500">Manage account status and reset doctor or manager passwords.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm font-medium">Role
              <select className="field" value={roleFilter} onChange={(event) => { setRoleFilter(event.target.value); setLoading(true); }}>
                <option value="">All roles</option>
                <option value="DOCTOR">Doctor</option>
                <option value="MANAGER">Manager</option>
                <option value="ADMIN">Admin</option>
                <option value="CUSTOMER">Customer</option>
              </select>
            </label>
            <label className="text-sm font-medium">Search
              <input className="field" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <button type="button" className="secondary-button" disabled={loading} onClick={() => void refresh()}>Refresh</button>
          </div>
        </div>
        {error && !resetForm && <p className="mb-4 text-sm text-red-800" role="alert">{error}</p>}
        {message && <p className="mb-4 text-sm text-green-800" role="status">{message}</p>}
        {loading && <p role="status" className="text-sm text-slate-500">Loading staff accounts…</p>}
        {!loading && (
          <>
            <div className="overflow-x-auto">
              <table className="workspace-table">
                <thead><tr><th>Email</th><th>Role</th><th>Account status</th><th>Login lock</th><th>Last login</th><th>Created</th><th>Actions</th></tr></thead>
                <tbody>
                  {userPage.pageItems.map((user) => {
                    const locked = Boolean(user.lockedUntil);
                    return (
                      <tr key={user.userId}>
                        <td>{user.email}</td>
                        <td>{user.role}</td>
                        <td>{user.accountStatus.replaceAll("_", " ")}</td>
                        <td>{locked ? `Locked until ${formatDate(user.lockedUntil)}` : user.failedLoginAttempts > 0 ? `${user.failedLoginAttempts} failed attempt(s)` : "—"}</td>
                        <td>{formatDate(user.lastLoginAt)}</td>
                        <td>{formatDate(user.createdAt)}</td>
                        <td>
                          <div className="flex min-w-48 flex-wrap gap-2">
                            {user.userId !== currentUserId &&
                              (user.accountStatus === "ACTIVE" ? (
                                <>
                                  <button type="button" className="secondary-button" disabled={actingUserId === user.userId} onClick={() => void changeStatus(user, "suspend")}>Suspend</button>
                                  <button type="button" className="secondary-button" disabled={actingUserId === user.userId} onClick={() => void changeStatus(user, "disable")}>Deactivate</button>
                                </>
                              ) : ["PENDING", "SUSPENDED", "DISABLED"].includes(user.accountStatus) ? (
                                <button type="button" className="secondary-button" disabled={actingUserId === user.userId} onClick={() => void changeStatus(user, "activate")}>Activate</button>
                              ) : null)}
                            {(locked || user.failedLoginAttempts > 0) && (
                              <button type="button" className="secondary-button" disabled={actingUserId === user.userId} onClick={() => void changeStatus(user, "unlock")}>Unlock</button>
                            )}
                            {user.userId !== currentUserId && ["DOCTOR", "MANAGER"].includes(user.role) && (
                              <button type="button" className="secondary-button" disabled={actingUserId === user.userId} onClick={() => setResetForm({ user, password: "", confirmation: "" })}>Reset password</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {visibleUsers.length === 0 && <p className="workspace-empty">No staff accounts match this search.</p>}
            <Pagination
              page={userPage.page}
              totalPages={userPage.totalPages}
              onChange={userPage.setPage}
            />
          </>
        )}
      </section>
    </div>
  );
}
