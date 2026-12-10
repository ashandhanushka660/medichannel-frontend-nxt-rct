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

export function dateKeyInColombo(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = new Map(parts.map(({ type, value }) => [type, value]));
  const year = values.get("year");
  const month = values.get("month");
  const day = values.get("day");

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

export function colomboDateTime(date: string, time: string): Date | null {
  const normalizedTime = /^\d{2}:\d{2}$/.test(time) ? `${time}:00` : time;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !/^\d{2}:\d{2}:\d{2}$/.test(normalizedTime)
  ) {
    return null;
  }

  const value = new Date(`${date}T${normalizedTime}+05:30`);
  return Number.isNaN(value.getTime()) ? null : value;
}

export function colomboWeekRange(date: Date = new Date()) {
  const [year, month, day] = dateKeyInColombo(date).split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day));
  const weekday = start.getUTCDay();
  start.setUTCDate(start.getUTCDate() - ((weekday + 6) % 7));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);

  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}
