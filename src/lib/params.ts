import { dayOfWeek, parseLocalDate, type LocalDate } from "@/domain/dates";

/** Checks of values that come from the URL (route segments and `?query`). */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A malformed id is not a database error, just a page that doesn't exist. */
export function isUuid(value: string): boolean {
  return UUID.test(value);
}

/** `?week=`: a real calendar date that is a Monday (a plan's `weekStart`), else null. */
export function parseWeekParam(value: string | string[] | undefined): LocalDate | null {
  if (typeof value !== "string") return null;
  try {
    parseLocalDate(value);
  } catch {
    return null;
  }
  return dayOfWeek(value) === 0 ? value : null;
}
