import { describe, expect, it } from "vitest";
import { SLOTS, STAGES } from "./enums";
import { STAGE_CONFIGS, resolveStage, stageForAgeMonths } from "./stages";

describe("STAGE_CONFIGS", () => {
  it("covers 6–35 months without gaps or overlaps", () => {
    const ranges = STAGES.map((key) => STAGE_CONFIGS[key]);
    expect(ranges[0]?.minMonths).toBe(6);
    expect(ranges.at(-1)?.maxMonths).toBe(35);
    for (let i = 1; i < ranges.length; i++) {
      expect(ranges[i]?.minMonths).toBe((ranges[i - 1]?.maxMonths ?? NaN) + 1);
    }
  });

  it("only 12_18 is active in v1, with 5 daily slots", () => {
    const active = STAGES.filter((key) => STAGE_CONFIGS[key].status === "active");
    expect(active).toEqual(["12_18"]);
    expect(STAGE_CONFIGS["12_18"].slots).toEqual(SLOTS);
  });

  it("keys match their record entry", () => {
    for (const key of STAGES) expect(STAGE_CONFIGS[key].key).toBe(key);
  });
});

describe("stageForAgeMonths", () => {
  it.each([
    [5, null],
    [6, "under_12"],
    [11, "under_12"],
    [12, "12_18"],
    [14, "12_18"],
    [17, "12_18"],
    [18, "18_24"], // exactly 18 months goes to the higher stage
    [23, "18_24"],
    [24, "24_36"],
    [35, "24_36"],
    [36, null],
  ])("%i months → %s", (months, stage) => {
    expect(stageForAgeMonths(months)).toBe(stage);
  });
});

describe("resolveStage", () => {
  const baby = { birthDate: "2025-09-30" };

  it("computes age on the first day of the plan, not today", () => {
    expect(resolveStage(baby, "2026-11-30")).toEqual({
      ageMonths: 14,
      computed: "12_18",
      effective: "12_18",
    });
  });

  it("moves to the next stage on the exact 18-month day", () => {
    expect(resolveStage(baby, "2027-03-29").effective).toBe("12_18");
    expect(resolveStage(baby, "2027-03-30").effective).toBe("18_24");
  });

  it("a manual override wins over the computed stage", () => {
    const resolved = resolveStage({ ...baby, stageOverride: "12_18" }, "2027-04-05");
    expect(resolved.computed).toBe("18_24");
    expect(resolved.effective).toBe("12_18");
  });

  it("a null override falls back to the computed stage", () => {
    expect(resolveStage({ ...baby, stageOverride: null }, "2026-11-30").effective).toBe("12_18");
  });

  it("returns null for a child younger than 6 months", () => {
    expect(resolveStage({ birthDate: "2026-08-01" }, "2026-11-30")).toEqual({
      ageMonths: 3,
      computed: null,
      effective: null,
    });
  });
});
