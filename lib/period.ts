import { MONTH_KEY } from "./schemas";

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export type Period = { year: number; month: number };

export const pad2 = (n: number) => String(n).padStart(2, "0");
export const monthKey = ({ year, month }: Period) => `${year}-${pad2(month)}`;
export const monthLabel = ({ year, month }: Period) => `${MONTH_NAMES[month - 1]} ${year}`;
export const shortMonth = (month: number) => MONTH_NAMES[month - 1].slice(0, 3);

export function daysInMonth({ year, month }: Period) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function shiftMonth({ year, month }: Period, delta: number): Period {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Today's date in the configured timezone (call only at request time). */
export function todayIn(timezone: string): { date: string; period: Period } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  const year = Number(get("year"));
  const month = Number(get("month"));
  return { date: `${get("year")}-${get("month")}-${get("day")}`, period: { year, month } };
}

export function parseMonthParam(value: unknown, fallback: Period): Period {
  if (typeof value === "string" && MONTH_KEY.test(value)) {
    const [year, month] = value.split("-").map(Number);
    return { year, month };
  }
  return fallback;
}

export function parseYearParam(value: unknown, fallback: number): number {
  const year = typeof value === "string" ? Number(value) : NaN;
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : fallback;
}

export function periodFromDate(date: string): Period {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

export function isValidCalendarDate(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
