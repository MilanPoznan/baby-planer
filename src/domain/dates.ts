/**
 * Calendar dates without time or timezone, as ISO strings "YYYY-MM-DD".
 * The household's local date is resolved outside the domain and passed in.
 */
export type LocalDate = string;

export interface DateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function daysInMonth(year: number, month: number): number {
  // Day 0 of the next month is the last day of this month (UTC avoids DST issues).
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Parses "YYYY-MM-DD"; throws on malformed or impossible dates (e.g. 2026-02-30). */
export function parseLocalDate(value: LocalDate): DateParts {
  const match = ISO_DATE.exec(value);
  if (!match) throw new Error(`Invalid date "${value}": expected YYYY-MM-DD`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    throw new Error(`Invalid date "${value}": no such calendar day`);
  }
  return { year, month, day };
}

/**
 * Whole months between `from` and `to` (age in full months when `from` is the
 * birth date). When the anniversary day does not exist in the target month
 * (born on the 31st), the last day of that month counts as the anniversary.
 */
export function fullMonthsBetween(from: LocalDate, to: LocalDate): number {
  const a = parseLocalDate(from);
  const b = parseLocalDate(to);
  let months = (b.year - a.year) * 12 + (b.month - a.month);
  const anniversaryDay = Math.min(a.day, daysInMonth(b.year, b.month));
  if (b.day < anniversaryDay) months -= 1;
  return months;
}

const MS_PER_DAY = 86_400_000;

function toEpochDay(value: LocalDate): number {
  const { year, month, day } = parseLocalDate(value);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

function fromEpochDay(epochDay: number): LocalDate {
  return new Date(epochDay * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  return toEpochDay(to) - toEpochDay(from);
}

export function addDays(value: LocalDate, days: number): LocalDate {
  return fromEpochDay(toEpochDay(value) + days);
}

/** 0 = Monday … 6 = Sunday (weeks start on Monday, BUSINESS_LOGIC §12). */
export function dayOfWeek(value: LocalDate): number {
  return (new Date(toEpochDay(value) * MS_PER_DAY).getUTCDay() + 6) % 7;
}

/** Monday of the week `value` falls in (the planner's `weekStart`). */
export function startOfWeek(value: LocalDate): LocalDate {
  return addDays(value, -dayOfWeek(value));
}
