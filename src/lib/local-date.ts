import type { LocalDate } from "@/domain/dates";

/** The calendar date at `now` in a time zone (a household's `timezone`, e.g. "Europe/Belgrade"). */
export function localDateIn(now: Date, timeZone: string): LocalDate {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
