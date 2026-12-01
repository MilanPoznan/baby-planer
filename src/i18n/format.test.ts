import { describe, expect, it } from "vitest";
import { formatAmount } from "./format";

describe("formatAmount", () => {
  it.each([
    [1, "tbsp", "1 kašika"],
    [2, "tbsp", "2 kašike"],
    [5, "tbsp", "5 kašika"],
    [1.5, "tbsp", "1,5 kašike"],
    [21, "slice", "21 kriška"],
    [12, "slice", "12 kriški"],
    [22, "tsp", "22 kašičice"],
    [0.25, "pcs", "0,25 kom"],
    [740, "g", "740 g"],
  ] as const)("%d %s → %s", (amount, unit, text) => {
    expect(formatAmount(amount, unit)).toBe(text);
  });

  it("a pinch has no amount", () => {
    expect(formatAmount(null, "pinch")).toBe("po ukusu");
  });
});
