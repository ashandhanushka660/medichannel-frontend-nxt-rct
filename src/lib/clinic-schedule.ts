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

export function periodEndMinutes(period: ClinicPeriod) {
  return period === "MORNING" ? 12 * 60 + 30 : 15 * 60;
}

export function periodRange(period: ClinicPeriod) {
  const slot = CLINIC_SLOTS.find((item) => item.key === period);
  return slot ? `${slot.start}–${slot.end}` : "";
}
