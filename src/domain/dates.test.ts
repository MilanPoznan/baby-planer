import { describe, expect, it } from "vitest";
import {
  addDays,
  dayOfWeek,
  daysBetween,
  daysInMonth,
  fullMonthsBetween,
  parseLocalDate,
  startOfWeek,
} from "./dates";

describe("parseLocalDate", () => {
  it("parses a valid ISO date", () => {
    expect(parseLocalDate("2026-11-29")).toEqual({ year: 2026, month: 11, day: 29 });
  });

  it("accepts Feb 29 only in leap years", () => {
    expect(parseLocalDate("2024-02-29").day).toBe(29);
    expect(() => parseLocalDate("2025-02-29")).toThrow(/no such calendar day/);
  });

  it.each(["2026-1-5", "29.11.2026", "2026-11-29T10:00", ""])("rejects malformed %j", (value) => {
    expect(() => parseLocalDate(value)).toThrow(/expected YYYY-MM-DD/);
  });

  it.each(["2026-00-10", "2026-13-01", "2026-04-31", "2026-05-00"])(
    "rejects impossible %j",
    (value) => {
      expect(() => parseLocalDate(value)).toThrow(/no such calendar day/);
    },
  );
});

describe("daysInMonth", () => {
  it("knows month lengths including leap years", () => {
    expect(daysInMonth(2026, 1)).toBe(31);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
  });
});

describe("fullMonthsBetween", () => {
  it("counts whole months (14-month-old)", () => {
    expect(fullMonthsBetween("2025-09-15", "2026-11-29")).toBe(14);
  });

  it("a month is complete on the anniversary day, not the day before", () => {
    expect(fullMonthsBetween("2025-09-15", "2026-11-15")).toBe(14);
    expect(fullMonthsBetween("2025-09-15", "2026-11-14")).toBe(13);
  });

  it("is zero on the birth date", () => {
    expect(fullMonthsBetween("2026-01-10", "2026-01-10")).toBe(0);
  });

  it("uses the last day of a shorter month as the anniversary", () => {
    expect(fullMonthsBetween("2026-01-31", "2026-02-28")).toBe(1);
    expect(fullMonthsBetween("2026-01-31", "2026-02-27")).toBe(0);
    expect(fullMonthsBetween("2024-01-31", "2024-02-29")).toBe(1);
    expect(fullMonthsBetween("2026-03-31", "2026-04-30")).toBe(1);
  });

  it("crosses year boundaries", () => {
    expect(fullMonthsBetween("2025-12-20", "2026-12-20")).toBe(12);
    expect(fullMonthsBetween("2025-12-20", "2026-12-19")).toBe(11);
  });
});

describe("daysBetween / addDays / dayOfWeek", () => {
  it("counts calendar days, negative backwards", () => {
    expect(daysBetween("2026-12-07", "2026-12-21")).toBe(14);
    expect(daysBetween("2026-12-21", "2026-12-07")).toBe(-14);
    expect(daysBetween("2024-02-28", "2024-03-01")).toBe(2);
  });

  it("adds days across month and year boundaries", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-12-07", -1)).toBe("2026-12-06");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
  });

  it("numbers weekdays from Monday = 0 to Sunday = 6", () => {
    expect(dayOfWeek("2026-12-07")).toBe(0); // Monday
    expect(dayOfWeek("2026-12-09")).toBe(2); // Wednesday
    expect(dayOfWeek("2026-12-13")).toBe(6); // Sunday
  });
});

describe("startOfWeek", () => {
  it("returns the Monday of the week, across month and year boundaries", () => {
    expect(startOfWeek("2026-12-18")).toBe("2026-12-14"); // Friday
    expect(startOfWeek("2026-12-14")).toBe("2026-12-14"); // Monday itself
    expect(startOfWeek("2027-01-03")).toBe("2026-12-28"); // Sunday
  });
});
