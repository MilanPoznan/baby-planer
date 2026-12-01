import { describe, expect, it } from "vitest";
import { ingredientSchema, recipeSchema } from "./schemas";

const minimalIngredient = {
  slug: "banana",
  nameSr: "Banana",
  category: "fruit",
  allergens: [],
  defaultUnit: "pcs",
};

describe("ingredientSchema", () => {
  it("fills safe defaults and marks entries for review", () => {
    expect(ingredientSchema.parse(minimalIngredient)).toEqual({
      ...minimalIngredient,
      aliases: [],
      mayContain: [],
      minAgeMonths: 0,
      blocked: false,
      chokingHazard: false,
      ironSource: null,
      vitaminC: false,
      calciumRich: false,
      omega3: false,
      riceProduct: false,
      limitPerWeek: null,
      unitFactors: {},
      status: "verified",
      needsReview: true,
    });
  });

  it("requires an explicit allergen list (empty means 'none')", () => {
    const withoutAllergens: Record<string, unknown> = { ...minimalIngredient };
    delete withoutAllergens.allergens;
    expect(ingredientSchema.safeParse(withoutAllergens).success).toBe(false);
  });

  it("rejects unknown allergens, pinch as default unit and non-ASCII slugs", () => {
    expect(ingredientSchema.safeParse({ ...minimalIngredient, allergens: ["mleko"] }).success).toBe(
      false,
    );
    expect(ingredientSchema.safeParse({ ...minimalIngredient, defaultUnit: "pinch" }).success).toBe(
      false,
    );
    expect(ingredientSchema.safeParse({ ...minimalIngredient, slug: "spanać" }).success).toBe(
      false,
    );
  });
});

describe("recipeSchema", () => {
  const minimalRecipe = {
    slug: "kasa",
    name: "Kaša",
    mealTypes: ["breakfast"],
    stages: [{ stage: "12_18" }],
    prepMinutes: 10,
    baseServings: 2,
    main: "grain",
    ingredients: [{ ingredient: "ovsene-pahuljice", amount: 40, unit: "g" }],
    steps: ["Skuvaj."],
  };

  it("parses a recipe and defaults flags; recipes need review by default", () => {
    expect(recipeSchema.parse(minimalRecipe)).toMatchObject({
      fingerFood: false,
      freezable: false,
      needsReview: true,
    });
  });

  it("rejects a hand-entered allergen list: allergens are always derived", () => {
    expect(recipeSchema.safeParse({ ...minimalRecipe, allergens: ["milk"] }).success).toBe(false);
  });

  it("rejects unknown fields (typos) in recipes and their ingredients", () => {
    expect(recipeSchema.safeParse({ ...minimalRecipe, fingerfood: true }).success).toBe(false);
    expect(
      recipeSchema.safeParse({
        ...minimalRecipe,
        ingredients: [{ ingredient: "ovsene-pahuljice", amount: 40, unit: "g", unti: "g" }],
      }).success,
    ).toBe(false);
  });

  it("rejects empty meal types, non-positive amounts and prep times", () => {
    expect(recipeSchema.safeParse({ ...minimalRecipe, mealTypes: [] }).success).toBe(false);
    expect(recipeSchema.safeParse({ ...minimalRecipe, prepMinutes: 0 }).success).toBe(false);
    expect(
      recipeSchema.safeParse({
        ...minimalRecipe,
        ingredients: [{ ingredient: "ovsene-pahuljice", amount: 0, unit: "g" }],
      }).success,
    ).toBe(false);
  });
});
