import { describe, expect, it } from "vitest";
import { recipe } from "./__fixtures__/catalog";
import {
  ALL_INTRODUCED,
  PLANNER_RECIPES,
  WEEK_START,
  extraRecipe,
  plannerInput,
  uses,
} from "./__fixtures__/planner";
import { DEFAULT_PLANNER_CONFIG } from "./config";
import { prepareContext, type FeedbackEntry } from "./context";
import { addDays } from "./dates";

const info = (slug: string, overrides: Parameters<typeof plannerInput>[0] = {}) =>
  prepareContext(plannerInput(overrides)).bySlug.get(slug)!;
const before = (days: number) => addDays(WEEK_START, -days);

describe("prepareContext — safety (slot-independent hard rules)", () => {
  const withExtra = (...extra: ReturnType<typeof extraRecipe>[]) => ({
    recipes: [...PLANNER_RECIPES, ...extra],
  });

  it("accepts a plain recipe", () => {
    expect(info("lunch-1").safety).toBeNull();
  });

  it("rejects a recipe of another stage", () => {
    const r = extraRecipe("older", {
      stages: [{ stage: "18_24" }],
      ingredients: uses("junetina", "paprika"),
    });
    expect(info("older", withExtra(r)).safety).toBe("stage");
  });

  it.each(["avoid", "reaction"] as const)("rejects allergens with status %s", (status) => {
    expect(info("lunch-4", { allergenStatus: { ...ALL_INTRODUCED, fish: status } }).safety).toBe(
      "allergen",
    );
  });

  it("rejects excluded ingredients", () => {
    expect(info("lunch-2", { excludedIngredients: ["tofu"] }).safety).toBe("excluded_ingredient");
  });

  it("rejects ingredients above the baby's age (honey before 12 months)", () => {
    const r = extraRecipe("honey", { ingredients: uses("junetina", "med") });
    expect(info("honey", { ...withExtra(r), ageMonths: 11 }).safety).toBe("age");
    expect(info("honey", { ...withExtra(r), ageMonths: 12 }).safety).toBeNull();
  });

  it("rejects blocked ingredients", () => {
    const r = extraRecipe("salty", { ingredients: uses("junetina", "so") });
    expect(info("salty", withExtra(r)).safety).toBe("blocked");
  });

  it("treats a missing allergen status as unknown (new)", () => {
    const ctx = prepareContext(plannerInput({ allergenStatus: {} }));
    expect(ctx.statusOf("milk")).toBe("unknown");
    expect(ctx.bySlug.get("breakfast-3")?.newAllergens).toEqual(["milk"]);
  });

  it("rejects new allergens while introduction is paused", () => {
    const status = { ...ALL_INTRODUCED, milk: "unknown" as const };
    expect(
      info("breakfast-3", { allergenStatus: status, allergenIntroductionPaused: true }).safety,
    ).toBe("new_allergen_paused");
    expect(info("breakfast-3", { allergenStatus: status }).safety).toBeNull();
  });

  it("rejects a recipe that would introduce two new allergens at once", () => {
    const r = extraRecipe("two-new", { ingredients: uses("jaja", "jogurt") });
    const status = { ...ALL_INTRODUCED, egg: "unknown" as const, milk: "unknown" as const };
    expect(info("two-new", { ...withExtra(r), allergenStatus: status }).safety).toBe(
      "new_allergen_multiple",
    );
  });
});

describe("prepareContext — derived per-recipe facts", () => {
  it("lists vegetables, fruits, tracked and limited ingredients", () => {
    const r = extraRecipe("mix", {
      ingredients: uses("tuna", "paprika", "jabuka", "ulje", "pirinac"),
    });
    const i = info("mix", { recipes: [r] });
    expect(i).toMatchObject({
      vegetables: ["paprika"],
      fruits: ["jabuka"],
      trackedIngredients: ["tuna", "paprika", "jabuka", "pirinac"],
      limitedIngredients: [{ slug: "tuna", limit: 1 }],
      hasVegetable: true,
      rice: true,
      redMeatOrLegume: false,
    });
  });

  it("red meat or legume: a strong-iron meat or a legume main", () => {
    expect(info("lunch-1").redMeatOrLegume).toBe(true); // junetina
    expect(info("lunch-2").redMeatOrLegume).toBe(true); // legume main
    expect(info("lunch-4").redMeatOrLegume).toBe(false); // fish
  });

  it("fish target is 0 when fish is avoided, otherwise from config", () => {
    expect(prepareContext(plannerInput()).fishTarget).toBe(2);
    const avoid = { ...ALL_INTRODUCED, fish: "avoid" as const };
    expect(prepareContext(plannerInput({ allergenStatus: avoid })).fishTarget).toBe(0);
  });

  it("knows whether an oily-fish recipe is available", () => {
    expect(prepareContext(plannerInput()).oilyFishAvailable).toBe(true);
    const noFish = PLANNER_RECIPES.filter((r) => r.main !== "fish");
    expect(prepareContext(plannerInput({ recipes: noFish })).oilyFishAvailable).toBe(false);
  });

  it("measures days since the last allergen introduction", () => {
    expect(prepareContext(plannerInput()).lastIntroductionOffset).toBeNull();
    expect(
      prepareContext(plannerInput({ lastAllergenIntroducedOn: before(2) })).lastIntroductionOffset,
    ).toBe(2);
  });

  it("uses the default planner config when none is given", () => {
    expect(prepareContext({ ...plannerInput(), config: undefined }).config).toBe(
      DEFAULT_PLANNER_CONFIG,
    );
  });
});

describe("prepareContext — feedback weights (§8)", () => {
  const fb = (
    recipe: string,
    rating: FeedbackEntry["rating"],
    daysBefore: number,
  ): FeedbackEntry => ({
    recipe,
    rating,
    givenOn: before(daysBefore),
  });
  const weightWith = (...feedback: FeedbackEntry[]) => info("lunch-1", { feedback }).weight;

  it("favors never-tried recipes slightly (× 1.2)", () => {
    expect(weightWith()).toBeCloseTo(1.2);
  });

  it.each([
    ["loved", 1.6],
    ["ok", 1],
    ["disliked", 0.4],
    ["refused", 0.1],
  ] as const)("latest rating %s within 60 days → × %d", (rating, weight) => {
    expect(weightWith(fb("lunch-1", rating, 3))).toBeCloseTo(weight);
  });

  it("ratings older than 60 days only mark the recipe as tried", () => {
    expect(weightWith(fb("lunch-1", "loved", 61))).toBeCloseTo(1);
  });

  it("the latest rating wins regardless of input order; same day → later entry", () => {
    expect(weightWith(fb("lunch-1", "loved", 2), fb("lunch-1", "disliked", 10))).toBeCloseTo(1.6);
    expect(weightWith(fb("lunch-1", "loved", 2), fb("lunch-1", "ok", 2))).toBeCloseTo(1);
  });

  it("ignores ratings given after the planned week", () => {
    expect(
      weightWith({ recipe: "lunch-1", rating: "refused", givenOn: addDays(WEEK_START, 7) }),
    ).toBeCloseTo(1.2);
  });

  it("marks loved-recently and the refusal date", () => {
    expect(info("lunch-1", { feedback: [fb("lunch-1", "loved", 1)] }).lovedRecently).toBe(true);
    expect(info("lunch-1", { feedback: [fb("lunch-1", "refused", 1)] })).toMatchObject({
      lovedRecently: false,
      refusedOn: before(1),
    });
  });

  it("3+ disliked recipes sharing an ingredient lower every recipe with it (× 0.6)", () => {
    // banana is in breakfast-1, breakfast-3, snack-1 …; oil-like "other" ingredients never count
    const feedback = [
      fb("breakfast-1", "disliked", 1),
      fb("breakfast-3", "refused", 1),
      fb("snack-1", "disliked", 1),
    ];
    expect(info("breakfast-4", { feedback }).weight).toBeCloseTo(1.2 * 0.6);
    expect(info("lunch-1", { feedback }).weight).toBeCloseTo(1.2);
    const twoOnly = feedback.slice(0, 2);
    expect(info("breakfast-4", { feedback: twoOnly }).weight).toBeCloseTo(1.2);
  });

  it("does not count old or positive ratings toward ingredient dislike", () => {
    const feedback = [
      fb("breakfast-1", "disliked", 90),
      fb("breakfast-3", "loved", 1),
      fb("snack-1", "disliked", 1),
    ];
    expect(info("breakfast-4", { feedback }).weight).toBeCloseTo(1.2);
  });

  it("ignores 'other' ingredients (oil, spices) for ingredient dislike", () => {
    const oily = ["a", "b", "c", "d"].map((s) =>
      recipe({ slug: s, ingredients: uses("ulje", `banana`) }),
    );
    const feedback = ["a", "b", "c"].map((s) => fb(s, "disliked", 1));
    const oilOnly = oily.map((r) => ({ ...r, ingredients: uses("ulje", "cimet") }));
    expect(info("d", { recipes: oilOnly, feedback }).weight).toBeCloseTo(1.2);
    expect(info("d", { recipes: oily, feedback }).weight).toBeCloseTo(1.2 * 0.6);
  });
});
