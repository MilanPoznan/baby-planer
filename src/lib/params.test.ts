import { describe, expect, it } from "vitest";
import { isUuid, parseWeekParam } from "./params";

describe("isUuid", () => {
  it("accepts a uuid in either case and rejects anything else", () => {
    expect(isUuid("00000000-0000-4000-8000-00000000000A")).toBe(true);
    expect(isUuid("00000000-0000-4000-8000-00000000000")).toBe(false);
    expect(isUuid("abc")).toBe(false);
    expect(isUuid("00000000-0000-4000-8000-00000000000a; drop")).toBe(false);
  });
});

describe("parseWeekParam", () => {
  it("accepts a Monday", () => {
    expect(parseWeekParam("2026-12-21")).toBe("2026-12-21");
  });

  it.each([
    ["another weekday", "2026-12-22"],
    ["an impossible date", "2026-02-30"],
    ["a malformed value", "21.12.2026"],
    ["a repeated parameter", ["2026-12-21", "2026-12-28"]],
    ["no parameter", undefined],
  ])("rejects %s", (_, value) => {
    expect(parseWeekParam(value)).toBeNull();
  });
});
