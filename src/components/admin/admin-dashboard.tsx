"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AdminMessage, AdminPanel } from "@/components/admin/admin-ui";
import styles from "@/components/admin/admin-ui.module.css";
import { Spinner } from "@/components/common/loading-indicator";
import Workspace from "@/components/common/workspace";
import { apiRequest } from "@/lib/api";
import { SLMC_HINT, isValidSlmc, normalizeSlmc } from "@/lib/validation";

type AdminStats = {
  totalDoctors: number;
  totalAppointments: number;
};

type AdminUser = {
  userId: string;
  email: string;
  role: string;
  accountStatus: string;
};

type DashboardCounts = {
  activeAccounts: number;
  doctors: number;
  managers: number;
  appointments: number;
};

type Specialisation = {
  id: string;
  name: string;
  active?: boolean;
};

type PendingDoctor = {
  userId: string;
  email: string;
};

type AccountRole = "DOCTOR" | "MANAGER" | "CUSTOMER" | "ADMIN";

const numberFormatter = new Intl.NumberFormat("en-LK");
const roles: { value: AccountRole; label: string }[] = [
  { value: "DOCTOR", label: "Doctor" },
  { value: "MANAGER", label: "Manager" },
  { value: "CUSTOMER", label: "Patient" },
  { value: "ADMIN", label: "Administrator" },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readCount(record: Record<string, unknown>, key: string) {
  const value = record[key];
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    throw new Error("The backend returned invalid dashboard statistics.");
  }
  return value;
}

function parseAdminStats(value: unknown): AdminStats {
  if (!isRecord(value)) {
    throw new Error("The backend returned invalid dashboard statistics.");
  }
  return {
    totalDoctors: readCount(value, "totalDoctors"),
    totalAppointments: readCount(value, "totalAppointments"),
  };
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
      typeof item.accountStatus !== "string"
    ) {
      throw new Error("The backend returned an invalid staff account list.");
    }
    return {
      userId: item.userId,
      email: item.email,
      role: item.role,
      accountStatus: item.accountStatus,
    };
  });
}

function errorText(cause: unknown, fallback: string) {
  return cause instanceof Error ? cause.message : fallback;
}

async function fetchDashboardCounts(
  signal?: AbortSignal
): Promise<DashboardCounts> {
  const [statsValue, usersValue] = await Promise.all([
    apiRequest<unknown>("admin/stats", { signal }),
    apiRequest<unknown>("admin/users", { signal }),
  ]);
  const stats = parseAdminStats(statsValue);
  const users = parseAdminUsers(usersValue);
  return {
    activeAccounts: users.filter((user) => user.accountStatus === "ACTIVE")
      .length,
    doctors: stats.totalDoctors,
    managers: users.filter((user) => user.role === "MANAGER").length,
    appointments: stats.totalAppointments,
  };
}

export default function AdminDashboardContent() {
  const [counts, setCounts] = useState<DashboardCounts | null>(null);
  const [loadingCounts, setLoadingCounts] = useState(true);
  const [countsError, setCountsError] = useState("");
  const [specialisations, setSpecialisations] = useState<Specialisation[]>([]);
  const [loadingSpecialisations, setLoadingSpecialisations] = useState(true);
  const [specialisationError, setSpecialisationError] = useState("");
  const [role, setRole] = useState<AccountRole>("DOCTOR");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [qualification, setQualification] = useState("");
  const [specialisationId, setSpecialisationId] = useState("");
  const [consultationFee, setConsultationFee] = useState("0");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
  const [pendingDoctor, setPendingDoctor] = useState<PendingDoctor | null>(null);
  const [activatingDoctor, setActivatingDoctor] = useState(false);

  async function refreshCounts() {
    setLoadingCounts(true);
    setCountsError("");
    try {
      setCounts(await fetchDashboardCounts());
    } catch (cause: unknown) {
      setCountsError(
        errorText(cause, "Unable to load administrator dashboard statistics.")
      );
    } finally {
      setLoadingCounts(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    fetchDashboardCounts(controller.signal)
      .then((nextCounts) => {
        if (!controller.signal.aborted) setCounts(nextCounts);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setCountsError(
            errorText(cause, "Unable to load administrator dashboard statistics.")
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingCounts(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<unknown>("specialisations", { signal: controller.signal })
      .then((response) => {
        if (!Array.isArray(response)) {
          throw new Error("The backend returned an invalid specialisation list.");
        }
        const items = response.filter(
          (item): item is Specialisation =>
            isRecord(item) &&
            typeof item.id === "string" &&
            typeof item.name === "string" &&
            item.active !== false
        );
        setSpecialisations(items);
        setSpecialisationId(items[0]?.id ?? "");
        setSpecialisationError("");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setSpecialisationError(
            errorText(cause, "Unable to load specialisations.")
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSpecialisations(false);
      });
    return () => controller.abort();
  }, []);

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setFormSuccess("");
    setPendingDoctor(null);

    const encodedPasswordLength = new TextEncoder().encode(password).length;
    if (password.length < 8 || encodedPasswordLength > 72) {
      setFormError("Use a password of at least 8 characters and no more than 72 UTF-8 bytes.");
      return;
    }
    if (password !== confirmPassword) {
      setFormError("The password and confirmation do not match.");
      return;
    }
    if (
      !/[A-Za-z]/.test(password) ||
      !/\d/.test(password) ||
      !/[^A-Za-z0-9]/.test(password)
    ) {
      setFormError(
        "Passwords must include at least one letter, one number and one symbol."
      );
      return;
    }
    if (role === "DOCTOR" && !specialisationId) {
      setFormError("Select a specialisation before creating the doctor.");
      return;
    }
    const registration = normalizeSlmc(registrationNumber);
    if (role === "DOCTOR" && !isValidSlmc(registration)) {
      setFormError(`Enter the SLMC registration number. ${SLMC_HINT}`);
      return;
    }
    if (role === "DOCTOR") {
      const fee = Number(consultationFee);
      if (!Number.isFinite(fee) || fee < 0) {
        setFormError("Consultation fee must be a number of 0 or more.");
        return;
      }
    }

    setSubmitting(true);
    try {
      if (role === "DOCTOR") {
        const created = await apiRequest<{
          userId?: string;
          email?: string;
          accountStatus?: string;
        }>("doctors", {
          method: "POST",
          body: JSON.stringify({
            email: email.trim(),
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            registrationNumber: registration,
            qualification: qualification.trim() || null,
            specialisationId,
            consultationFee: Number(consultationFee),
            initialPassword: password,
            confirmPassword,
          }),
        });
        if (created.accountStatus === "PENDING" && created.userId) {
          setPendingDoctor({
            userId: created.userId,
            email: created.email || email.trim(),
          });
          setFormSuccess("Doctor account created and is awaiting activation.");
        } else {
          setFormSuccess(`Doctor account created for ${created.email || email.trim()}.`);
        }
      } else {
        await apiRequest("admin/users", {
          method: "POST",
          body: JSON.stringify({
            role,
            email: email.trim(),
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            password,
            confirmPassword,
          }),
        });
        setFormSuccess(
          `${roles.find((item) => item.value === role)?.label ?? "User"} account created for ${email.trim()}.`
        );
      }
      setFirstName("");
      setLastName("");
      setEmail("");
      setRegistrationNumber("");
      setQualification("");
      setConsultationFee("0");
      setPassword("");
      setConfirmPassword("");
      await refreshCounts();
    } catch (cause: unknown) {
      setFormError(errorText(cause, "Unable to create the account."));
    } finally {
      setSubmitting(false);
    }
  }

  async function activatePendingDoctor() {
    if (!pendingDoctor) return;
    setActivatingDoctor(true);
    setFormError("");
    try {
      await apiRequest(`admin/users/${encodeURIComponent(pendingDoctor.userId)}/activate`, {
        method: "PATCH",
        body: JSON.stringify({}),
      });
      setFormSuccess(`Doctor account for ${pendingDoctor.email} is active.`);
      setPendingDoctor(null);
      await refreshCounts();
    } catch (cause: unknown) {
      setFormError(
        errorText(cause, "The doctor was created but could not be activated.")
      );
    } finally {
      setActivatingDoctor(false);
    }
  }

  return (
    <Workspace
      role="admin"
      title="System dashboard"
      description="Live hospital-wide counts"
    >
      <div className={styles.stack}>
        <AdminPanel
          title="System dashboard"
          description="Live hospital-wide counts"
          action={
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => void refreshCounts()}
              disabled={loadingCounts}
            >
              {loadingCounts ? "Refreshing…" : "↻ Refresh"}
            </button>
          }
        >
          {countsError && <AdminMessage tone="error">{countsError}</AdminMessage>}
          <div className={styles.metricsGrid} aria-label="Hospital totals">
            {[
              ["Active accounts", counts?.activeAccounts],
              ["Doctors", counts?.doctors],
              ["Managers", counts?.managers],
              ["Total appointments", counts?.appointments],
            ].map(([label, value]) => (
              <article className={styles.metricCard} key={label}>
                <span className={styles.metricLabel}>{label}</span>
                <strong className={styles.metricValue}>
                  {typeof value === "number"
                    ? numberFormatter.format(value)
                    : loadingCounts
                      ? "…"
                      : "—"}
                </strong>
              </article>
            ))}
          </div>
        </AdminPanel>

        <AdminPanel
          title="Create staff account"
          description="Add a doctor, manager, patient, or administrator account."
        >
          <div className={styles.stack}>
            {formError && <AdminMessage tone="error">{formError}</AdminMessage>}
            {formSuccess && <AdminMessage tone="success">{formSuccess}</AdminMessage>}
            {pendingDoctor && (
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => void activatePendingDoctor()}
                disabled={activatingDoctor}
              >
                {activatingDoctor ? (
                  <>
                    <Spinner small /> Activating…
                  </>
                ) : (
                  "Activate doctor account"
                )}
              </button>
            )}
            <form className={styles.formGrid} onSubmit={createAccount}>
              <label className={styles.fieldLabel}>
                First name
                <input
                  required
                  maxLength={100}
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                />
              </label>
              <label className={styles.fieldLabel}>
                Last name
                <input
                  required
                  maxLength={100}
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                />
              </label>
              <label className={styles.fieldLabel}>
                Email
                <input
                  required
                  type="email"
                  maxLength={254}
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label className={styles.fieldLabel}>
                Role
                <select
                  value={role}
                  onChange={(event) => setRole(event.target.value as AccountRole)}
                >
                  {roles.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              {role === "DOCTOR" && (
                <>
                  <label className={styles.fieldLabel}>
                    Registration number (SLMC)
                    <input
                      required
                      maxLength={10}
                      placeholder="SLMC-12345"
                      aria-describedby="admin-slmc-hint"
                      value={registrationNumber}
                      onChange={(event) => setRegistrationNumber(event.target.value)}
                    />
                    <span id="admin-slmc-hint" className={styles.fieldHint}>
                      {SLMC_HINT}
                    </span>
                  </label>
                  <label className={styles.fieldLabel}>
                    Qualifications
                    <input
                      maxLength={255}
                      placeholder="MBBS, MS…"
                      value={qualification}
                      onChange={(event) => setQualification(event.target.value)}
                    />
                  </label>
                  <label className={styles.fieldLabel}>
                    Specialisation
                    <select
                      required
                      value={specialisationId}
                      disabled={loadingSpecialisations || specialisations.length === 0}
                      onChange={(event) => setSpecialisationId(event.target.value)}
                    >
                      <option value="">
                        {loadingSpecialisations
                          ? "Loading specialisations…"
                          : "Select specialisation…"}
                      </option>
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
                      value={consultationFee}
                      onChange={(event) => setConsultationFee(event.target.value)}
                    />
                  </label>
                </>
              )}
              <label className={styles.fieldLabel}>
                Initial password (8+ chars)
                <input
                  required
                  type="password"
                  minLength={8}
                  maxLength={72}
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              <label className={styles.fieldLabel}>
                Confirm password
                <input
                  required
                  type="password"
                  minLength={8}
                  maxLength={72}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                />
              </label>
              {role === "DOCTOR" && specialisationError && (
                <div className={styles.formWide}>
                  <AdminMessage tone="error">{specialisationError}</AdminMessage>
                </div>
              )}
              <p className={`${styles.notice} ${styles.formWide}`}>
                {role === "DOCTOR"
                  ? "Doctor passwords also need a letter, number, and symbol. Passwords are never displayed or returned by the API."
                  : "The new account is created through the administrator API. Passwords are never displayed or returned by the API."}
              </p>
              <button
                type="submit"
                className={`${styles.primaryButton} ${styles.fullWidthButton}`}
                disabled={
                  submitting ||
                  (role === "DOCTOR" &&
                    (loadingSpecialisations || specialisations.length === 0))
                }
              >
                {submitting ? (
                  <>
                    <Spinner small /> Creating account…
                  </>
                ) : (
                  "Create account"
                )}
              </button>
            </form>
          </div>
        </AdminPanel>
      </div>
    </Workspace>
  );
}
