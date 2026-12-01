import { describe, expect, it } from "vitest";
import { mulberry32, weightedIndex } from "./random";

describe("mulberry32", () => {
  it("is deterministic per seed and returns values in [0, 1)", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const values = Array.from({ length: 100 }, () => a());
    expect(values).toEqual(Array.from({ length: 100 }, () => b()));
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
  });

  it("differs between seeds", () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

describe("weightedIndex", () => {
  it("picks indices proportionally to weight", () => {
    const rng = mulberry32(7);
    const counts = [0, 0];
    for (let i = 0; i < 10_000; i++) counts[weightedIndex([1, 3], rng)]!++;
    expect((counts[1] as number) / 10_000).toBeGreaterThan(0.72);
    expect((counts[1] as number) / 10_000).toBeLessThan(0.78);
  });

  it("maps the random value onto cumulative weights", () => {
    expect(weightedIndex([1, 1, 2], () => 0)).toBe(0);
    expect(weightedIndex([1, 1, 2], () => 0.3)).toBe(1);
    expect(weightedIndex([1, 1, 2], () => 0.6)).toBe(2);
  });

  it("falls back to the last index when rounding leaves nothing", () => {
    expect(weightedIndex([1, 1], () => 1)).toBe(1);
  });
});
