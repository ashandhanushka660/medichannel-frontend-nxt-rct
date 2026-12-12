/**
 * Validation rules shared by the patient-facing and staff forms.
 *
 * These mirror the business rules in the IT404050 Assignment 2 brief so
 * that the browser rejects the same input the Spring Boot API rejects.
 * They are intentionally small, pure functions that can be unit tested.
 */

/** BR-10: 9 digits followed by V/X, or 12 digits. */
export const NIC_PATTERN = /^(?:\d{9}[VX]|\d{12})$/;
export const NIC_HINT = "Use 9 digits followed by V or X, or the 12-digit number.";

/** BR-10: Sri Lankan mobile numbers use 07XXXXXXXX. */
export const PHONE_PATTERN = /^07\d{8}$/;
export const PHONE_HINT = "Use the 07XXXXXXXX mobile format.";

/** Accept the historic five-digit and legacy eight-digit SLMC forms. */
export const SLMC_PATTERN = /^SLMC-(?:\d{5}|\d{8})$/;
export const SLMC_HINT = "Use the SLMC-12345 or SLMC-01112555 format.";

/** Hospital room identifiers use R followed by two or three digits. */
export const ROOM_PATTERN = /^R\d{2,3}$/;
export const ROOM_HINT = "Use an R followed by 2 or 3 digits, such as R01 or R001.";

/** BR-10: 8+ characters with a letter, a number and a symbol. */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;
export const PASSWORD_HINT =
  "At least 8 characters with a letter, a number and a symbol.";

export function normalizeNic(value: string): string {
  return value.replace(/[\s-]/g, "").toUpperCase();
}

export function isValidNic(value: string): boolean {
  return NIC_PATTERN.test(normalizeNic(value));
}

export function normalizePhone(value: string): string {
  return value.replace(/[\s()-]/g, "");
}

export function isValidPhone(value: string): boolean {
  return PHONE_PATTERN.test(normalizePhone(value));
}

/**
 * Accepts an SLMC prefix with spaces or different casing, or digits alone,
 * and returns the canonical stored form.
 */
export function normalizeSlmc(value: string): string {
  const digits = value.replace(/[^0-9]/g, "");
  return digits ? `SLMC-${digits}` : "";
}

export function isValidSlmc(value: string): boolean {
  return SLMC_PATTERN.test(normalizeSlmc(value));
}

export function normalizeRoomNumber(value: string): string {
  return value.trim().toUpperCase();
}

export function isValidRoomNumber(value: string): boolean {
  return ROOM_PATTERN.test(normalizeRoomNumber(value));
}

export function passwordProblem(value: string): string | null {
  if (value.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (new TextEncoder().encode(value).length > PASSWORD_MAX_LENGTH) {
    return `Password must not exceed ${PASSWORD_MAX_LENGTH} bytes.`;
  }
  if (!/[A-Za-z]/.test(value)) {
    return "Password must contain at least one letter.";
  }
  if (!/\d/.test(value)) {
    return "Password must contain at least one number.";
  }
  if (!/[^A-Za-z0-9]/.test(value)) {
    return "Password must contain at least one symbol.";
  }
  return null;
}

/** A patient account needs both a first and a last name. */
export function fullNameProblem(value: string): string | null {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) {
    return "Enter your first and last name.";
  }
  if (value.trim().length > 200) {
    return "Name must not exceed 200 characters.";
  }
  return null;
}

export function dateOfBirthProblem(value: string): string | null {
  if (!value) return "Date of birth is required.";
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return "Enter a valid date of birth.";
  const today = new Date();
  if (parsed.getTime() > today.getTime()) {
    return "Date of birth cannot be in the future.";
  }
  let age = today.getUTCFullYear() - parsed.getUTCFullYear();
  const month = today.getUTCMonth() - parsed.getUTCMonth();
  if (month < 0 || (month === 0 && today.getUTCDate() < parsed.getUTCDate())) {
    age -= 1;
  }
  if (age > 120) return "Enter a realistic date of birth.";
  return null;
}

export function emailProblem(value: string): string | null {
  const email = value.trim();
  if (!email) return "Email is required.";
  if (email.length > 254) return "Email must not exceed 254 characters.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "Enter a valid email address.";
  }
  return null;
}
