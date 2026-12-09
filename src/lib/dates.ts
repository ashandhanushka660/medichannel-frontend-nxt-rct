import { periodEndMinutes, type ClinicPeriod } from "@/lib/clinic-schedule";

function colomboParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return new Map(parts.map(({ type, value }) => [type, value]));
}

export function dateKeyInColombo(date: Date = new Date()) {
  const parts = colomboParts(date);
  const year = parts.get("year");
  const month = parts.get("month");
  const day = parts.get("day");
  if (!year || !month || !day) {
    throw new Error("Unable to determine the hospital's local date.");
  }
  return `${year}-${month}-${day}`;
}

export function earliestBookableDateInColombo(
  period: ClinicPeriod,
  date: Date = new Date()
) {
  const parts = colomboParts(date);
  const hour = Number(parts.get("hour"));
  const minute = Number(parts.get("minute"));
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) {
    throw new Error("Unable to determine the hospital's local time.");
  }

  const today = dateKeyInColombo(date);
  const currentMinutes = hour * 60 + minute;
  const periodEnd = periodEndMinutes(period);
  if (currentMinutes < periodEnd) return today;

  const [year, month, day] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1))
    .toISOString()
    .slice(0, 10);
}

export function colomboDateTime(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}(?::\d{2})?$/.test(time)) {
    return null;
  }
  const normalizedTime = time.length === 5 ? `${time}:00` : time;
  const result = new Date(`${date}T${normalizedTime}+05:30`);
  return Number.isNaN(result.getTime()) ? null : result;
}
