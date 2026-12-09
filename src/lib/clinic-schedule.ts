export type ClinicPeriod = "MORNING" | "EVENING";

export const CLINIC_SLOTS: Array<{
  key: ClinicPeriod;
  label: string;
  start: string;
  end: string;
}> = [
  { key: "MORNING", label: "Morning", start: "07:00", end: "12:30" },
  { key: "EVENING", label: "Afternoon", start: "13:30", end: "15:00" },
];

export const CLINIC_BREAK = { start: "12:30", end: "13:30" };
export const DOCTOR_DUTY = { start: "07:00", end: "16:00" };
export const SAME_DAY_BOOKING_CUTOFF = "15:00";

export function periodForStartTime(
  startTime: string | null | undefined
): ClinicPeriod | null {
  const start = timeToMinutes(startTime ?? "");
  if (start === null) return null;

  for (const slot of CLINIC_SLOTS) {
    const slotStart = timeToMinutes(slot.start);
    const slotEnd = timeToMinutes(slot.end);
    if (
      slotStart !== null &&
      slotEnd !== null &&
      start >= slotStart &&
      start < slotEnd
    ) {
      return slot.key;
    }
  }
  return null;
}

export function clinicSlot(period: ClinicPeriod) {
  return CLINIC_SLOTS.find((slot) => slot.key === period) ?? null;
}

export function timeToMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * The two published number-issuing windows. A session is bookable only when
 * it starts and ends inside the same window; nothing is issued during the
 * 12:30–13:30 break.
 */
export function sessionPeriod(
  startTime: string | null | undefined,
  endTime: string | null | undefined
): ClinicPeriod | null {
  if (!startTime || !endTime) return null;
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  if (start === null || end === null || end <= start) return null;

  for (const slot of CLINIC_SLOTS) {
    const slotStart = timeToMinutes(slot.start);
    const slotEnd = timeToMinutes(slot.end);
    if (
      slotStart !== null &&
      slotEnd !== null &&
      start >= slotStart &&
      end <= slotEnd
    ) {
      return slot.key;
    }
  }
  return null;
}

export function periodLabel(period: ClinicPeriod | null): string {
  if (!period) return "Outside clinic slots";
  return CLINIC_SLOTS.find((slot) => slot.key === period)?.label ?? period;
}

export function periodRange(period: ClinicPeriod): string {
  const slot = clinicSlot(period);
  return slot ? `${slot.start}–${slot.end}` : "";
}
