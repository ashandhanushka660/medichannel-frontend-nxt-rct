"use client";

import {
  useContext,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import Workspace, {
  WorkspaceIdentityContext,
} from "@/components/common/workspace";
import Pagination, { usePagination } from "@/components/common/pagination";
import { LoadingIndicator } from "@/components/common/loading-indicator";
import { AdminMessage, AdminPanel } from "@/components/admin/admin-ui";
import { SLMC_HINT, isValidSlmc, normalizeSlmc } from "@/lib/validation";
import styles from "@/components/admin/admin-ui.module.css";
import { apiRequest } from "@/lib/api";

type AdminUser = {
  userId: string;
  email: string;
  role: "DOCTOR" | "MANAGER" | "ADMIN" | string;
  accountStatus: string;
  doctorId: string | null;
  firstName?: string | null;
  lastName?: string | null;
};

type DoctorProfile = {
  doctorId: string;
  firstName: string;
  lastName: string;
  registrationNumber: string;
  qualification: string | null;
  specialisationId: string;
  consultationFee: number | string;
};

type Specialisation = {
  id: string;
  name: string;
};

type AccountDialog =
  | { type: "edit"; user: AdminUser }
  | { type: "reset"; user: AdminUser }
  | { type: "delete"; user: AdminUser }
  | null;

const PAGE_SIZE = 25;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseAdminUsers(value: unknown): AdminUser[] {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned an invalid staff account list.");
  }
  return value.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.userId !== "string" ||
      typeof item.email !== "string" ||
      typeof item.role !== "string" ||
      typeof item.accountStatus !== "string" ||
      (typeof item.doctorId !== "string" && item.doctorId != null)
    ) {
      throw new Error("The backend returned an invalid staff account list.");
    }
    return {
      userId: item.userId,
      email: item.email,
      role: item.role,
      accountStatus: item.accountStatus,
      doctorId: typeof item.doctorId === "string" ? item.doctorId : null,
      firstName: typeof item.firstName === "string" ? item.firstName : null,
      lastName: typeof item.lastName === "string" ? item.lastName : null,
    };
  });
}

function parseDoctorProfiles(value: unknown): DoctorProfile[] {
  if (!Array.isArray(value)) {
    throw new Error("The backend returned an invalid doctor profile list.");
  }
  return value.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.doctorId !== "string" ||
      typeof item.firstName !== "string" ||
      typeof item.lastName !== "string" ||
      typeof item.registrationNumber !== "string" ||
      typeof item.specialisationId !== "string" ||
      (typeof item.consultationFee !== "number" &&
        typeof item.consultationFee !== "string")
    ) {
        throw new Error("The backend returned an invalid doctor profile list.");
    }
    return {
        doctorId: item.doctorId,
        firstName: item.firstName,
        lastName: item.lastName,
        registrationNumber: item.registrationNumber,
        qualification:
          typeof item.qualification === "string" ? item.qualification : null,
        specialisationId: item.specialisationId,
        consultationFee: item.consultationFee,
    };
  });
}

function titleCase(value: string) {
  return value
    .replace(/[._0-9]+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function displayName(user: AdminUser, profile?: DoctorProfile) {
  if (user.role === "DOCTOR" && profile) {
    return `Dr. ${profile.firstName} ${profile.lastName}`;
  }
  if (user.firstName || user.lastName) {
    return `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim();
  }
  const fallback = titleCase(user.email.split("@")[0] ?? "");
  return user.role === "MANAGER"
    ? `${fallback} (Manager)`
    : user.role === "ADMIN"
      ? `${fallback} (Admin)`
      : fallback || user.email;
}

function errorText(cause: unknown, fallback: string) {
  return cause instanceof Error ? cause.message : fallback;
}

export default function AdminUsers() {
  const { email: ownEmail } = useContext(WorkspaceIdentityContext);
  const [accounts, setAccounts] = useState<AdminUser[]>([]);
  const [doctorProfiles, setDoctorProfiles] = useState(
    new Map<string, DoctorProfile>()
  );
  const [specialisations, setSpecialisations] = useState<Specialisation[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadToken, setReloadToken] = useState(0);
  const [error, setError] = useState("");
  const [profileError, setProfileError] = useState("");
  const [success, setSuccess] = useState("");
  const [actionId, setActionId] = useState("");
  const [dialog, setDialog] = useState<AccountDialog>(null);
  const [editEmail, setEditEmail] = useState("");
  const [editFirstName, setEditFirstName] = useState("");
  const [editLastName, setEditLastName] = useState("");
  const [editRegistrationNumber, setEditRegistrationNumber] = useState("");
  const [editQualification, setEditQualification] = useState("");
  const [editSpecialisationId, setEditSpecialisationId] = useState("");
  const [editConsultationFee, setEditConsultationFee] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [confirmResetPassword, setConfirmResetPassword] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [dialogError, setDialogError] = useState("");

  const staffAccounts = useMemo(
    () =>
      accounts
        .filter((user) =>
          ["DOCTOR", "MANAGER", "ADMIN"].includes(user.role)
        )
        .sort((left, right) => {
          const leftProfile = left.doctorId
            ? doctorProfiles.get(left.doctorId)
            : undefined;
          const rightProfile = right.doctorId
            ? doctorProfiles.get(right.doctorId)
            : undefined;
          return displayName(left, leftProfile).localeCompare(
            displayName(right, rightProfile)
          );
        }),
    [accounts, doctorProfiles]
  );
  const { page, pageItems, setPage, total, totalPages } = usePagination(
    staffAccounts,
    PAGE_SIZE
  );

  function refreshAccounts() {
    setLoading(true);
    setError("");
    setProfileError("");
    setReloadToken((token) => token + 1);
  }

  useEffect(() => {
    const controller = new AbortController();

    Promise.allSettled([
      apiRequest<unknown>("admin/users", { signal: controller.signal }),
      apiRequest<unknown>("doctors", { signal: controller.signal }),
      apiRequest<unknown>("specialisations", { signal: controller.signal }),
    ])
      .then(([usersResult, doctorsResult, specialisationsResult]) => {
        if (controller.signal.aborted) return;
        if (usersResult.status === "rejected") throw usersResult.reason;
        setAccounts(parseAdminUsers(usersResult.value));

        if (doctorsResult.status === "fulfilled") {
          try {
            const profiles = parseDoctorProfiles(doctorsResult.value);
            setDoctorProfiles(
              new Map(profiles.map((profile) => [profile.doctorId, profile]))
            );
          } catch {
            setDoctorProfiles(new Map());
            setProfileError(
              "Doctor profiles could not be loaded; doctor editing may be unavailable."
            );
          }
        } else {
          setDoctorProfiles(new Map());
          setProfileError(
            "Doctor profiles could not be loaded; doctor editing may be unavailable."
          );
        }

        if (specialisationsResult.status === "fulfilled") {
          if (!Array.isArray(specialisationsResult.value)) {
            setSpecialisations([]);
            setProfileError(
              "Specialisations could not be loaded; doctor editing may be unavailable."
            );
          } else {
            setSpecialisations(
              specialisationsResult.value.filter(
                (item): item is Specialisation =>
                  isRecord(item) &&
                  typeof item.id === "string" &&
                  typeof item.name === "string" &&
                  item.active !== false
              )
            );
          }
        } else {
          setSpecialisations([]);
          setProfileError(
            "Specialisations could not be loaded; doctor editing may be unavailable."
          );
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(errorText(cause, "Unable to load staff accounts."));
          setAccounts([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [reloadToken]);

  useEffect(() => {
    if (!dialog) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !actionId) setDialog(null);
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [dialog, actionId]);

  function openEdit(user: AdminUser) {
    const profile = user.doctorId
      ? doctorProfiles.get(user.doctorId)
      : undefined;
    setEditEmail(user.email);
    setEditFirstName(profile?.firstName ?? user.firstName ?? "");
    setEditLastName(profile?.lastName ?? user.lastName ?? "");
    setEditRegistrationNumber(profile?.registrationNumber ?? "");
    setEditQualification(profile?.qualification ?? "");
    setEditSpecialisationId(profile?.specialisationId ?? "");
    setEditConsultationFee(
      profile ? String(profile.consultationFee) : ""
    );
    setDialogError("");
    setDialog({ type: "edit", user });
  }

  function closeDialog() {
    if (actionId) return;
    setDialog(null);
    setDialogError("");
    setResetPassword("");
    setConfirmResetPassword("");
    setDeleteConfirmation("");
  }

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dialog?.type !== "edit") return;
    setActionId(dialog.user.userId);
    setDialogError("");
    try {
      if (dialog.user.role === "DOCTOR") {
        if (!dialog.user.doctorId) {
          throw new Error("This doctor account has no clinical profile to edit.");
        }
        const registration = normalizeSlmc(editRegistrationNumber);
        if (!isValidSlmc(registration)) {
          throw new Error(`Enter the SLMC registration number. ${SLMC_HINT}`);
        }
        const fee = Number(editConsultationFee);
        if (!Number.isFinite(fee) || fee < 0) {
          throw new Error("Consultation fee must be a number of 0 or more.");
        }
        await apiRequest(`doctors/${encodeURIComponent(dialog.user.doctorId)}`, {
          method: "PUT",
          body: JSON.stringify({
            firstName: editFirstName.trim(),
            lastName: editLastName.trim(),
            registrationNumber: registration,
            qualification: editQualification.trim() || null,
            specialisationId: editSpecialisationId,
            consultationFee: Number(editConsultationFee),
          }),
        });
      } else {
        await apiRequest(
          `admin/users/${encodeURIComponent(dialog.user.userId)}`,
          {
            method: "PATCH",
            body: JSON.stringify({ email: editEmail.trim() }),
          }
        );
      }
      setDialog(null);
      setSuccess("Account updated successfully.");
      refreshAccounts();
    } catch (cause: unknown) {
      setDialogError(errorText(cause, "Unable to update the account."));
    } finally {
      setActionId("");
    }
  }

  async function toggleAccount(user: AdminUser) {
    setActionId(user.userId);
    setError("");
    setSuccess("");
    try {
      const action = user.accountStatus === "ACTIVE" ? "suspend" : "activate";
      await apiRequest(
        `admin/users/${encodeURIComponent(user.userId)}/${action}`,
        { method: "PATCH", body: JSON.stringify({}) }
      );
      setSuccess(
        `${displayName(user, user.doctorId ? doctorProfiles.get(user.doctorId) : undefined)} was ${action === "suspend" ? "deactivated" : "activated"}.`
      );
      refreshAccounts();
    } catch (cause: unknown) {
      setError(errorText(cause, "Unable to update the account status."));
    } finally {
      setActionId("");
    }
  }

  async function confirmDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dialog?.type !== "delete") return;
    if (deleteConfirmation.trim() !== "DELETE") {
      setDialogError("Type DELETE exactly to confirm.");
      return;
    }
    setActionId(dialog.user.userId);
    setDialogError("");
    try {
      await apiRequest(`admin/users/${encodeURIComponent(dialog.user.userId)}`, {
        method: "DELETE",
      });
      setDialog(null);
      setDeleteConfirmation("");
      setSuccess("Account deactivated. Its history is retained.");
      refreshAccounts();
    } catch (cause: unknown) {
      setDialogError(errorText(cause, "Unable to delete the account."));
    } finally {
      setActionId("");
    }
  }

  async function confirmReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dialog?.type !== "reset") return;
    if (
      resetPassword.length < 8 ||
      new TextEncoder().encode(resetPassword).length > 72
    ) {
      setDialogError("Use a password of at least 8 characters and no more than 72 UTF-8 bytes.");
      return;
    }
    if (resetPassword !== confirmResetPassword) {
      setDialogError("The password and confirmation do not match.");
      return;
    }
    setActionId(dialog.user.userId);
    setDialogError("");
    try {
      await apiRequest(
        `admin/users/${encodeURIComponent(dialog.user.userId)}/reset-password`,
        {
          method: "POST",
          body: JSON.stringify({
            newPassword: resetPassword,
            confirmPassword: confirmResetPassword,
          }),
        }
      );
      setDialog(null);
      setResetPassword("");
      setConfirmResetPassword("");
      setSuccess(
        `Password reset for ${dialog.user.email}. Their active sessions were signed out.`
      );
      refreshAccounts();
    } catch (cause: unknown) {
      setDialogError(errorText(cause, "Unable to reset the password."));
    } finally {
      setActionId("");
    }
  }

  function roleClass(role: string) {
    if (role === "DOCTOR") return styles.pillDoctor;
    if (role === "MANAGER") return styles.pillManager;
    return styles.pillAdmin;
  }

  return (
    <Workspace
      role="admin"
      title="Staff accounts"
      description="Manage hospital staff accounts."
    >
      <AdminPanel
        title="Staff accounts"
        description="Live hospital staff accounts from the database."
        action={
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={refreshAccounts}
            disabled={loading}
          >
            {loading ? "Refreshing…" : "↻ Refresh"}
          </button>
        }
      >
        <div className={styles.stack}>
          <p className={styles.notice}>
            Staff accounts: you can edit, deactivate, reset passwords, and delete accounts here.
          </p>
          {error && <AdminMessage tone="error">{error}</AdminMessage>}
          {success && <AdminMessage tone="success">{success}</AdminMessage>}
          {profileError && <AdminMessage tone="info">{profileError}</AdminMessage>}
          {loading && (
            <p className="text-sm text-slate-500">
              <LoadingIndicator label="Loading staff accounts…" />
            </p>
          )}
          {!loading && !error && (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((user) => {
                    const profile = user.doctorId
                      ? doctorProfiles.get(user.doctorId)
                      : undefined;
                    const isSelf =
                      Boolean(ownEmail) &&
                      user.email.toLowerCase() === ownEmail.toLowerCase();
                    const isDeleted = user.accountStatus === "DELETED";
                    const canReset =
                      user.role === "DOCTOR" || user.role === "MANAGER";
                    return (
                      <tr key={user.userId}>
                        <td>
                          <strong>{displayName(user, profile)}</strong>
                        </td>
                        <td>{user.email}</td>
                        <td>
                          <span className={`${styles.pill} ${roleClass(user.role)}`}>
                            {user.role === "CUSTOMER" ? "PATIENT" : user.role}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`${styles.pill}${user.accountStatus === "ACTIVE" ? "" : ` ${styles.pillInactive}`}`}
                          >
                            {user.accountStatus}
                          </span>
                        </td>
                        <td>
                          <div className={styles.actions}>
                            {!isDeleted && (
                              <button
                                type="button"
                                className={styles.button}
                                disabled={
                                  Boolean(actionId) ||
                                  (user.role === "DOCTOR" && !profile)
                                }
                                onClick={() => openEdit(user)}
                              >
                                Edit
                              </button>
                            )}
                            {!isDeleted && !isSelf && (
                              <button
                                type="button"
                                className={styles.button}
                                disabled={actionId === user.userId}
                                onClick={() => void toggleAccount(user)}
                              >
                                {user.accountStatus === "ACTIVE"
                                  ? "Deactivate"
                                  : "Activate"}
                              </button>
                            )}
                            {!isDeleted && !isSelf && canReset && (
                              <button
                                type="button"
                                className={styles.button}
                                disabled={Boolean(actionId)}
                                onClick={() => {
                                  setDialogError("");
                                  setResetPassword("");
                                  setConfirmResetPassword("");
                                  setDialog({ type: "reset", user });
                                }}
                              >
                                Reset password
                              </button>
                            )}
                            {!isDeleted && !isSelf && (
                              <button
                                type="button"
                                className={styles.dangerButton}
                                disabled={Boolean(actionId)}
                                onClick={() => {
                                  setDialogError("");
                                  setDeleteConfirmation("");
                                  setDialog({ type: "delete", user });
                                }}
                              >
                                Delete
                              </button>
                            )}
                            {isSelf && (
                              <span className="text-xs text-slate-500">
                                Current account
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {pageItems.length === 0 && (
                    <tr>
                      <td className={styles.emptyCell} colSpan={5}>
                        No staff accounts found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          {!loading && !error && (
            <Pagination
              page={page - 1}
              pageSize={PAGE_SIZE}
              totalElements={total}
              totalPages={totalPages}
              onPageChange={(nextPage) => setPage(nextPage + 1)}
              label="staff accounts"
            />
          )}
        </div>
      </AdminPanel>

      {dialog && (
        <div
          className={styles.dialogBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDialog();
          }}
        >
          <section
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-account-dialog-title"
            tabIndex={-1}
          >
            <header className={styles.dialogHeader}>
              <div>
                <h2 id="admin-account-dialog-title">
                  {dialog.type === "edit"
                    ? "Edit account"
                    : dialog.type === "reset"
                      ? "Reset password"
                      : "Delete account"}
                </h2>
                <p>{dialog.user.email}</p>
              </div>
              <button
                type="button"
                className={styles.button}
                onClick={closeDialog}
                disabled={Boolean(actionId)}
                aria-label="Close dialog"
              >
                Close
              </button>
            </header>
            {dialogError && <AdminMessage tone="error">{dialogError}</AdminMessage>}

            {dialog.type === "edit" && (
              <form className={styles.stack} onSubmit={saveAccount}>
                {dialog.user.role === "DOCTOR" ? (
                  <>
                    <label className={styles.fieldLabel}>
                      First name
                      <input
                        required
                        value={editFirstName}
                        onChange={(event) => setEditFirstName(event.target.value)}
                      />
                    </label>
                    <label className={styles.fieldLabel}>
                      Last name
                      <input
                        required
                        value={editLastName}
                        onChange={(event) => setEditLastName(event.target.value)}
                      />
                    </label>
                    <label className={styles.fieldLabel}>
                      Registration number
                      <input
                        required
                        maxLength={10}
                        placeholder="SLMC-12345"
                        title={SLMC_HINT}
                        value={editRegistrationNumber}
                        onChange={(event) =>
                          setEditRegistrationNumber(event.target.value)
                        }
                      />
                    </label>
                    <label className={styles.fieldLabel}>
                      Qualification
                      <input
                        value={editQualification}
                        onChange={(event) => setEditQualification(event.target.value)}
                      />
                    </label>
                    <label className={styles.fieldLabel}>
                      Specialisation
                      <select
                        required
                        value={editSpecialisationId}
                        onChange={(event) =>
                          setEditSpecialisationId(event.target.value)
                        }
                      >
                        <option value="">Select specialisation…</option>
                        {specialisations.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className={styles.fieldLabel}>
                      Consultation fee (LKR)
                      <input
                        required
                        type="number"
                        min="0"
                        step="0.01"
                        value={editConsultationFee}
                        onChange={(event) =>
                          setEditConsultationFee(event.target.value)
                        }
                      />
                    </label>
                  </>
                ) : (
                  <label className={styles.fieldLabel}>
                    Email
                    <input
                      required
                      type="email"
                      maxLength={254}
                      value={editEmail}
                      onChange={(event) => setEditEmail(event.target.value)}
                    />
                  </label>
                )}
                <div className={styles.dialogActions}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={closeDialog}
                    disabled={Boolean(actionId)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className={styles.primaryButton}
                    disabled={Boolean(actionId)}
                  >
                    {actionId ? "Saving…" : "Save changes"}
                  </button>
                </div>
              </form>
            )}

            {dialog.type === "reset" && (
              <form className={styles.stack} onSubmit={confirmReset}>
                <label className={styles.fieldLabel}>
                  New password
                  <input
                    required
                    type="password"
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                    value={resetPassword}
                    onChange={(event) => setResetPassword(event.target.value)}
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Confirm new password
                  <input
                    required
                    type="password"
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                    value={confirmResetPassword}
                    onChange={(event) =>
                      setConfirmResetPassword(event.target.value)
                    }
                  />
                </label>
                <p className={styles.notice}>
                  Password reset signs the account out of existing sessions.
                </p>
                <div className={styles.dialogActions}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={closeDialog}
                    disabled={Boolean(actionId)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className={styles.primaryButton}
                    disabled={Boolean(actionId)}
                  >
                    {actionId ? "Resetting…" : "Reset password"}
                  </button>
                </div>
              </form>
            )}

            {dialog.type === "delete" && (
              <form className={styles.stack} onSubmit={confirmDelete}>
                <p className={styles.notice}>
                  This disables the account. Its appointment and audit history will be retained. Type DELETE to confirm.
                </p>
                <label className={styles.fieldLabel}>
                  Confirmation
                  <input
                    required
                    value={deleteConfirmation}
                    onChange={(event) =>
                      setDeleteConfirmation(event.target.value)
                    }
                    autoComplete="off"
                  />
                </label>
                <div className={styles.dialogActions}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={closeDialog}
                    disabled={Boolean(actionId)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className={styles.dangerButton}
                    disabled={Boolean(actionId)}
                  >
                    {actionId ? "Deleting…" : "Delete account"}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </Workspace>
  );
}
