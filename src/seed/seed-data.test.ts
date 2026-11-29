import { describe, expect, it } from "vitest";
import { buildCatalog, deriveRecipeFacts } from "@/domain/derive";
import type { Allergen } from "@/domain/enums";
import { formatIssue, validateCatalog, validateRecipes } from "@/domain/validate";
import { EXPECTED_ALLERGENS } from "./expected-allergens";
import { loadSeed } from "./load";

// BUSINESS_LOGIC §14 "Podaci": tests on the real system seed.
const { ingredients, recipes } = loadSeed();
const catalog = buildCatalog(ingredients);
const forStage = recipes.filter((r) => r.stages.some((s) => s.stage === "12_18"));
const count = (mealType: string) =>
  forStage.filter((r) => r.mealTypes.some((m) => m === mealType)).length;

describe("seed: structure and validation", () => {
  it("catalog passes validation", () => {
    expect(validateCatalog(ingredients).map(formatIssue)).toEqual([]);
  });

  it("recipes pass validation (known ingredients, no blocked, age-appropriate, convertible units, 2+ ingredients, 1+ step)", () => {
    expect(validateRecipes(recipes, catalog).map(formatIssue)).toEqual([]);
  });

  it("has 20 breakfasts, 20 lunches, 20 dinners and at least 30 snacks for 12_18", () => {
    expect({
      breakfast: count("breakfast"),
      lunch: count("lunch"),
      dinner: count("dinner"),
    }).toEqual({
      breakfast: 20,
      lunch: 20,
      dinner: 20,
    });
    expect(count("snack")).toBeGreaterThanOrEqual(30);
  });

  it("system catalog entries are verified and nothing is reviewed yet (needs_review until a pediatrician signs off)", () => {
    expect(ingredients.filter((i) => i.status !== "verified").map((i) => i.slug)).toEqual([]);
    expect(ingredients.filter((i) => !i.needsReview).map((i) => i.slug)).toEqual([]);
    expect(recipes.filter((r) => !r.needsReview).map((r) => r.slug)).toEqual([]);
  });

  it("system recipes use no honey (policy: no added sugar; honey is still allowed in user recipes from 12 months)", () => {
    expect(
      recipes.filter((r) => r.ingredients.some((i) => i.ingredient === "med")).map((r) => r.slug),
    ).toEqual([]);
  });
});

describe("seed: allergens are derived from ingredients", () => {
  it("derived allergens match the independent expectation for every recipe", () => {
    const mismatches = recipes
      .map((r) => ({
        slug: r.slug,
        derived: deriveRecipeFacts(r, catalog).allergens,
        expected: EXPECTED_ALLERGENS[r.slug],
      }))
      .filter(({ derived, expected }) => JSON.stringify(derived) !== JSON.stringify(expected));
    expect(mismatches).toEqual([]);
  });

  it("the expectation covers exactly the seed recipes", () => {
    expect(Object.keys(EXPECTED_ALLERGENS).sort()).toEqual(recipes.map((r) => r.slug).sort());
  });

  it("prototype bug d11: banana-oat muffins with yogurt are labeled with milk", () => {
    const muffins = recipes.find((r) => r.legacyId === "d11");
    expect(muffins && deriveRecipeFacts(muffins, catalog).allergens).toContain("milk");
  });

  // Safety net for catalog edits: an ingredient whose name clearly signals an
  // allergen must declare it. (Name-based, so it only catches obvious slips.)
  const SIGNALS: [RegExp, Allergen][] = [
    [/jogurt|mleko|\bsir\b|skuta|pavlaka|kajmak|maslac/i, "milk"],
    [/\bjaj/i, "egg"],
    [/brašno|hleb|testenin|(?<!kukuruzni )griz|kuskus|ovsen|tortilj|keks|lazanj|špaget/i, "gluten"],
    [/riba|losos|oslić|pastrmk|tuna|ajkul|sabljark|marlin/i, "fish"],
    [/kikiriki/i, "peanut"],
    [/humus|susam|tahini/i, "sesame"],
    [/tofu|soj/i, "soy"],
    [/orah|orasi|orašast|badem|lešnik/i, "tree_nut"],
  ];

  it.each(SIGNALS)("ingredients named like %s declare %s", (pattern, allergen) => {
    const missing = ingredients
      .filter((i) => [i.nameSr, ...i.aliases].some((name) => pattern.test(name)))
      .filter((i) => !i.allergens.includes(allergen))
      .map((i) => i.slug);
    expect(missing).toEqual([]);
  });
});
