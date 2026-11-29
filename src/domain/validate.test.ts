import { describe, expect, it } from "vitest";
import { FIXTURE_INGREDIENTS, ingredient, recipe } from "./__fixtures__/catalog";
import { buildCatalog } from "./derive";
import { formatIssue, validateCatalog, validateRecipes } from "./validate";

const catalog = buildCatalog(FIXTURE_INGREDIENTS);
const g = (slug: string) => ({ ingredient: slug, amount: 10, unit: "g" as const });

describe("validateCatalog", () => {
  it("accepts a consistent catalog", () => {
    expect(validateCatalog(FIXTURE_INGREDIENTS)).toEqual([]);
  });

  it("flags duplicate slugs", () => {
    const issues = validateCatalog([
      ingredient({ slug: "a" }),
      ingredient({ slug: "a", nameSr: "A2" }),
    ]);
    expect(issues).toContainEqual({ code: "DUPLICATE_INGREDIENT_SLUG", ingredient: "a" });
  });

  it("flags a name or alias used by two ingredients (variants must be one ingredient)", () => {
    const issues = validateCatalog([
      ingredient({ slug: "jogurt", nameSr: "Jogurt" }),
      ingredient({
        slug: "jogurt-nezasladjen",
        nameSr: "Jogurt nezaslađen",
        aliases: [" jogurt "],
      }),
    ]);
    expect(issues).toEqual([
      {
        code: "NAME_COLLISION",
        ingredient: "jogurt-nezasladjen",
        detail: '"jogurt" also names jogurt',
      },
    ]);
  });

  it("allows an ingredient to repeat its own name as an alias", () => {
    expect(validateCatalog([ingredient({ slug: "a", nameSr: "Sir", aliases: ["sir"] })])).toEqual(
      [],
    );
  });

  it.each([
    ["dairy", "milk"],
    ["egg", "egg"],
    ["fish", "fish"],
  ] as const)("a %s ingredient must declare %s", (category, allergen) => {
    expect(validateCatalog([ingredient({ slug: "x", category, allergens: [] })])).toEqual([
      { code: "CATEGORY_ALLERGEN_MISSING", ingredient: "x", detail: allergen },
    ]);
  });

  it("flags traces that are already declared allergens", () => {
    const issues = validateCatalog([
      ingredient({ slug: "x", allergens: ["gluten"], mayContain: ["gluten", "egg"] }),
    ]);
    expect(issues).toEqual([
      { code: "MAY_CONTAIN_OVERLAPS_ALLERGENS", ingredient: "x", detail: "gluten" },
    ]);
  });

  it("flags a conversion factor for the default unit itself", () => {
    const issues = validateCatalog([
      ingredient({ slug: "x", defaultUnit: "g", unitFactors: { g: 2 } }),
    ]);
    expect(issues).toEqual([{ code: "FACTOR_FOR_DEFAULT_UNIT", ingredient: "x" }]);
  });
});

describe("validateRecipes", () => {
  it("accepts a valid recipe", () => {
    const r = recipe({
      slug: "ok",
      ingredients: [g("ovsene-pahuljice"), { ingredient: "banana", amount: 1, unit: "pcs" }],
    });
    expect(validateRecipes([r], catalog)).toEqual([]);
  });

  it("flags duplicate recipe slugs", () => {
    const r = recipe({ slug: "dup", ingredients: [g("ovsene-pahuljice"), g("spanac")] });
    expect(validateRecipes([r, r], catalog)).toEqual([
      { code: "DUPLICATE_RECIPE_SLUG", recipe: "dup" },
    ]);
  });

  it("requires at least 2 ingredients and 1 step", () => {
    const r = recipe({ slug: "thin", ingredients: [g("ovsene-pahuljice")], steps: [] });
    expect(validateRecipes([r], catalog)).toEqual([
      { code: "TOO_FEW_INGREDIENTS", recipe: "thin" },
      { code: "TOO_FEW_STEPS", recipe: "thin" },
    ]);
  });

  it("flags duplicate meal types, stages and ingredients", () => {
    const r = recipe({
      slug: "dups",
      mealTypes: ["lunch", "lunch"],
      stages: [{ stage: "12_18" }, { stage: "12_18" }],
      ingredients: [g("spanac"), g("spanac")],
    });
    expect(validateRecipes([r], catalog)).toEqual([
      { code: "DUPLICATE_MEAL_TYPE", recipe: "dups" },
      { code: "DUPLICATE_STAGE", recipe: "dups" },
      { code: "DUPLICATE_RECIPE_INGREDIENT", recipe: "dups", ingredient: "spanac" },
    ]);
  });

  it("flags unknown ingredients", () => {
    const r = recipe({ slug: "u", ingredients: [g("spanac"), g("zmajevo-voce")] });
    expect(validateRecipes([r], catalog)).toEqual([
      { code: "UNKNOWN_INGREDIENT", recipe: "u", ingredient: "zmajevo-voce" },
    ]);
  });

  it("flags blocked ingredients (salt, sugar…)", () => {
    const r = recipe({ slug: "b", ingredients: [g("spanac"), g("so")] });
    expect(validateRecipes([r], catalog)).toEqual([
      { code: "BLOCKED_INGREDIENT", recipe: "b", ingredient: "so" },
    ]);
  });

  it("flags an ingredient whose minimum age is above the start of the recipe's stage (honey before 12 months)", () => {
    const under12 = recipe({
      slug: "h",
      stages: [{ stage: "under_12" }],
      ingredients: [g("ovsene-pahuljice"), g("med")],
    });
    expect(validateRecipes([under12], catalog)).toEqual([
      {
        code: "INGREDIENT_TOO_YOUNG_FOR_STAGE",
        recipe: "h",
        ingredient: "med",
        detail: "under_12 starts at 6 months, ingredient needs 12",
      },
    ]);
    const toddler = recipe({ slug: "h2", ingredients: [g("ovsene-pahuljice"), g("med")] });
    expect(validateRecipes([toddler], catalog)).toEqual([]);
  });

  it("flags units that cannot be summed in the shopping list", () => {
    const r = recipe({
      slug: "u",
      ingredients: [g("spanac"), { ingredient: "banana", amount: 100, unit: "g" }],
    });
    expect(validateRecipes([r], catalog)).toEqual([
      { code: "UNIT_NOT_CONVERTIBLE", recipe: "u", ingredient: "banana", detail: "g" },
    ]);
  });
});

describe("formatIssue", () => {
  it("formats code, location and detail for developers", () => {
    expect(
      formatIssue({ code: "UNIT_NOT_CONVERTIBLE", recipe: "r", ingredient: "i", detail: "g" }),
    ).toBe("UNIT_NOT_CONVERTIBLE (recipe r, ingredient i): g");
    expect(formatIssue({ code: "DUPLICATE_RECIPE_SLUG", recipe: "r" })).toBe(
      "DUPLICATE_RECIPE_SLUG (recipe r)",
    );
    expect(formatIssue({ code: "TOO_FEW_STEPS" })).toBe("TOO_FEW_STEPS");
  });
});
