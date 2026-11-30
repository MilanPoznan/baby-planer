import { describe, expect, it } from "vitest";
import { ingredient } from "./__fixtures__/catalog";
import { isUsableUnit, toDefaultUnit } from "./units";

const oil = ingredient({ slug: "ulje", defaultUnit: "ml" });
const hummus = ingredient({ slug: "humus", defaultUnit: "tbsp" });
const flour = ingredient({ slug: "brasno", defaultUnit: "g" });
const pepper = ingredient({ slug: "paprika", defaultUnit: "g", unitFactors: { pcs: 150 } });

describe("toDefaultUnit", () => {
  it("returns the same amount for the default unit", () => {
    expect(toDefaultUnit(40, "g", flour)).toBe(40);
  });

  it("converts spoons to ml with universal measures", () => {
    expect(toDefaultUnit(1, "tbsp", oil)).toBe(15);
    expect(toDefaultUnit(2, "tsp", oil)).toBe(10);
  });

  it("converts within the volume family to a spoon default unit", () => {
    expect(toDefaultUnit(3, "tsp", hummus)).toBe(1);
    expect(toDefaultUnit(30, "ml", hummus)).toBe(2);
  });

  it("uses an ingredient-specific factor when there is no universal conversion", () => {
    expect(toDefaultUnit(0.5, "pcs", pepper)).toBe(75);
  });

  it("returns null when no conversion is known (never guesses)", () => {
    expect(toDefaultUnit(1, "pcs", flour)).toBeNull();
    expect(toDefaultUnit(1, "tbsp", flour)).toBeNull();
    expect(toDefaultUnit(100, "g", oil)).toBeNull();
  });

  it("never sums a pinch", () => {
    expect(toDefaultUnit(1, "pinch", flour)).toBeNull();
  });
});

describe("isUsableUnit", () => {
  it("accepts convertible units and pinch, rejects the rest", () => {
    expect(isUsableUnit("tsp", oil)).toBe(true);
    expect(isUsableUnit("pinch", flour)).toBe(true);
    expect(isUsableUnit("pcs", pepper)).toBe(true);
    expect(isUsableUnit("slice", flour)).toBe(false);
  });
});
