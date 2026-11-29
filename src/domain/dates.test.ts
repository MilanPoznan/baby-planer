import { describe, expect, it } from "vitest";
import { daysInMonth, fullMonthsBetween, parseLocalDate } from "./dates";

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
