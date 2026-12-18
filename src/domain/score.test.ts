import { describe, expect, it } from "vitest";
import {
  ALL_INTRODUCED,
  LIGHT_CONFIG,
  PLANNER_RECIPES,
  WEEK_START,
  extraRecipe,
  plannerInput,
  uses,
} from "./__fixtures__/planner";
import { prepareContext, type PlannerInput } from "./context";
import { addDays } from "./dates";
import type { Slot } from "./enums";
import {
  goalComparison,
  scorePlan,
  worsenedGoals,
  type PlacedRecipe,
  type ScoreRule,
} from "./score";

const rice = extraRecipe("rice", {
  mealTypes: ["snack"],
  main: "grain",
  ingredients: uses("pirinac", "banana"),
});
const meatSnack = extraRecipe("meat-snack", {
  mealTypes: ["snack"],
  main: "meat",
  ingredients: uses("junetina", "banana"),
});

function scorer(overrides: Partial<PlannerInput> = {}) {
  const ctx = prepareContext(plannerInput({ recipes: [...PLANNER_RECIPES, rice], ...overrides }));
  const at = (day: number, slot: Slot, slug: string): PlacedRecipe => ({
    day,
    slot,
    info: ctx.bySlug.get(slug)!,
  });
  const score = (placed: PlacedRecipe[]) => {
    const result = scorePlan(placed, ctx);
    const line = (rule: ScoreRule) => result.lines.find((l) => l.rule === rule);
    return { result, line };
  };
  return { at, score };
}

describe("scorePlan", () => {
  it("never reports -0 points (a score stored as JSON must equal the original)", () => {
    const { result } = scorer().score([]);
    expect(result.lines.filter((l) => Object.is(l.points, -0))).toEqual([]);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it("an empty plan misses every goal with the configured penalties", () => {
    const { score } = scorer();
    const { result, line } = score([]);
    expect(line("main_variety")).toEqual({
      rule: "main_variety",
      points: -20,
      actual: 0,
      target: 5,
      met: false,
    });
    expect(line("vegetable_each_meal")).toMatchObject({
      actual: 0,
      target: 0,
      met: true,
      points: 0,
    });
    expect(line("distinct_vegetables")?.points).toBe(-10);
    expect(line("distinct_fruits")?.points).toBe(-8);
    expect(line("finger_food_daily")?.points).toBe(-21);
    expect(line("iron_weekly")?.points).toBe(-28);
    expect(line("iron_daily")?.points).toBe(-56);
    expect(line("red_meat_or_legume")?.points).toBe(-9);
    expect(line("meat_weekly")).toMatchObject({ actual: 0, target: 5, points: -20, met: false });
    expect(line("animal_source_daily")).toMatchObject({ actual: 0, target: 7, points: -28 });
    expect(line("fish_target")).toMatchObject({ actual: 0, target: 2, points: -12, met: false });
    expect(line("oily_fish")).toMatchObject({ actual: 0, met: false, points: -3 });
    expect(line("calcium_daily")).toMatchObject({ actual: 0, target: 14, points: -14 });
    expect(line("quick_weekday")).toMatchObject({ actual: 0, points: 0, met: null, target: null });
    expect(result.total).toBeCloseTo(result.lines.reduce((s, l) => s + l.points, 0));
  });

  it("variety: bonus at 5+ mains in lunch/dinner; penalty per main over 6 meals", () => {
    const { at, score } = scorer();
    const varied = score([
      at(0, "lunch", "lunch-1"), // meat
      at(1, "lunch", "lunch-2"), // legume
      at(2, "lunch", "lunch-3"), // vegetable
      at(3, "lunch", "lunch-4"), // fish
      at(4, "dinner", "dinner-1"), // egg
    ]);
    expect(varied.line("main_variety")).toMatchObject({ actual: 5, met: true, points: 4 });
    const sameMain = score([0, 1, 2, 3, 4, 5, 6].map((d) => at(d, "lunch", "lunch-1")));
    expect(sameMain.line("main_overuse")).toMatchObject({ actual: 1, met: false, points: -3 });
  });

  it("vegetables in every lunch/dinner; distinct vegetables and fruits", () => {
    const { at, score } = scorer();
    const { line } = score([
      at(0, "lunch", "lunch-1"),
      at(0, "dinner", "dinner-2"),
      at(0, "snack_am", "snack-1"),
    ]);
    expect(line("vegetable_each_meal")).toMatchObject({
      actual: 1,
      target: 2,
      met: false,
      points: -2,
    });
    expect(line("distinct_vegetables")).toMatchObject({ actual: 1, points: -8 });
    expect(line("distinct_fruits")).toMatchObject({ actual: 2, points: -4 }); // banana, jabuka
  });

  it("penalizes one ingredient in more than 8 meals and more than 4 rice meals", () => {
    const { at, score } = scorer();
    const bananas = [0, 1, 2, 3, 4, 5, 6].flatMap((d) => [
      at(d, "snack_am", "rice"),
      at(d, "snack_pm", "snack-1"),
    ]);
    const { line } = score(bananas);
    // banana is in 14 meals (6 over the limit of 8); pirinač and jabuka in 7 (fine)
    expect(line("ingredient_overuse")).toMatchObject({ actual: 6, points: -6 });
    expect(line("rice_limit")).toMatchObject({ actual: 7, target: 4, met: false, points: -9 });
  });

  it("iron: weekly count of iron-rich mains, daily presence, red meat/legumes, vitamin C bonus", () => {
    const { at, score } = scorer();
    const { line } = score([
      at(0, "lunch", "lunch-1"), // junetina + paprika: iron + vitamin C, red meat
      at(1, "lunch", "lunch-2"), // tofu: one moderate source → not iron-rich, legume
      at(2, "breakfast", "breakfast-2"), // jaja + spanać: iron-rich
      at(3, "snack_am", "breakfast-2"), // snacks count for the daily goal only
    ]);
    expect(line("iron_weekly")).toMatchObject({ actual: 2, target: 7, points: -20 });
    expect(line("iron_daily")).toMatchObject({ actual: 3, points: -32 });
    expect(line("red_meat_or_legume")).toMatchObject({ actual: 2, points: -3 });
    expect(line("iron_vitamin_c")).toMatchObject({ actual: 1, points: 1 });
  });

  it("fish: exactly the target, with at least one oily fish when available", () => {
    const { at, score } = scorer();
    const { line } = score([at(0, "lunch", "lunch-4"), at(3, "lunch", "lunch-8")]);
    expect(line("fish_target")).toMatchObject({ actual: 2, met: true, points: 0 });
    expect(line("oily_fish")).toMatchObject({ actual: 2, met: true, points: 0 });
  });

  it("lean fish counts toward the fish goal but not toward oily fish", () => {
    const lean = extraRecipe("oslic-lunch", {
      main: "fish",
      ingredients: uses("oslic", "sargarepa"),
    });
    const { at, score } = scorer({ recipes: [...PLANNER_RECIPES, lean] });
    const { line } = score([at(0, "lunch", "oslic-lunch")]);
    expect(line("fish_target")).toMatchObject({ actual: 1, met: false });
    expect(line("oily_fish")).toMatchObject({ actual: 0, met: false });
  });

  it("no fish goal (and no oily-fish line) when fish is avoided", () => {
    const { score } = scorer({ allergenStatus: { ...ALL_INTRODUCED, fish: "avoid" } });
    const { line } = score([]);
    expect(line("fish_target")).toMatchObject({ target: 0, met: true });
    expect(line("oily_fish")).toBeUndefined();
  });

  it("meat: main meals with meat as the main food; a meat snack does not count", () => {
    const { at, score } = scorer({ recipes: [...PLANNER_RECIPES, meatSnack] });
    const { line } = score([
      at(0, "lunch", "lunch-1"),
      at(2, "lunch", "lunch-5"),
      at(1, "snack_am", "meat-snack"),
    ]);
    expect(line("meat_weekly")).toMatchObject({ actual: 2, target: 5, met: false, points: -12 });
  });

  it("meat: the target is the household setting, and 0 turns the goal off", () => {
    const withTarget = (meatMealsPerWeekMin: number) =>
      scorer({ config: { ...LIGHT_CONFIG, meatMealsPerWeekMin } });
    const two = withTarget(2);
    const { line } = two.score([two.at(0, "lunch", "lunch-1"), two.at(2, "lunch", "lunch-5")]);
    expect(line("meat_weekly")).toMatchObject({ actual: 2, target: 2, met: true, points: 0 });
    expect(withTarget(0).score([]).line("meat_weekly")).toMatchObject({ met: true, points: 0 });
  });

  it("meat, fish or egg every day: any meal counts, snacks included", () => {
    const { at, score } = scorer({ recipes: [...PLANNER_RECIPES, meatSnack] });
    const { line } = score([
      at(0, "breakfast", "breakfast-2"), // egg
      at(1, "lunch", "lunch-4"), // fish
      at(2, "snack_pm", "meat-snack"), // meat in a snack
      at(2, "lunch", "lunch-1"), // a second one on the same day counts once
      at(3, "lunch", "lunch-2"), // tofu: not an animal source
    ]);
    expect(line("animal_source_daily")).toMatchObject({
      actual: 3,
      target: 7,
      met: false,
      points: -16,
    });
  });

  it("calcium: 2 calcium-rich items per day", () => {
    const { at, score } = scorer();
    const { line } = score([at(0, "breakfast", "breakfast-3"), at(0, "snack_am", "snack-2")]);
    expect(line("calcium_daily")).toMatchObject({ actual: 2, target: 14, points: -12 });
  });

  it("practicality: weekday quick/freezable meals and total prep time", () => {
    const slow = extraRecipe("slow", { prepMinutes: 50, ingredients: uses("junetina", "paprika") });
    const { at, score } = scorer({ recipes: [...PLANNER_RECIPES, slow] });
    const { line } = score([
      at(0, "lunch", "lunch-1"), // quick weekday meal
      at(1, "lunch", "slow"), // slow
      at(1, "snack_am", "snack-1"), // snacks do not count
      at(5, "lunch", "lunch-2"), // weekend does not count
    ]);
    expect(line("quick_weekday")).toMatchObject({ actual: 1, points: 1 });
    expect(line("prep_total")?.actual).toBe(80);
    expect(line("prep_total")?.points).toBeCloseTo(-0.8);
  });

  it("finger food: days with something the baby can eat by hand", () => {
    const { at, score } = scorer();
    const { line } = score([at(0, "breakfast", "breakfast-1"), at(1, "breakfast", "breakfast-2")]);
    expect(line("finger_food_daily")).toMatchObject({ actual: 1, points: -18 }); // breakfast-1 only
  });

  it("tolerance: introduced allergens appearing at least twice", () => {
    const { at, score } = scorer();
    const placed = [at(0, "breakfast", "breakfast-3"), at(1, "snack_am", "snack-2")]; // milk ×2
    expect(score(placed).line("tolerance")).toMatchObject({ actual: 1, points: 1 });
    const unknownMilk = scorer({ allergenStatus: { ...ALL_INTRODUCED, milk: "unknown" } });
    const placed2 = [
      unknownMilk.at(0, "breakfast", "breakfast-3"),
      unknownMilk.at(1, "snack_am", "snack-2"),
    ];
    expect(unknownMilk.score(placed2).line("tolerance")).toMatchObject({ actual: 0 });
  });

  it("preference: loved meals add, disliked meals subtract (ln of the weight × 2)", () => {
    const feedback = [
      { recipe: "lunch-1", rating: "loved" as const, givenOn: addDays(WEEK_START, -1) },
      { recipe: "lunch-2", rating: "disliked" as const, givenOn: addDays(WEEK_START, -1) },
    ];
    const { at, score } = scorer({ feedback });
    expect(score([at(0, "lunch", "lunch-1")]).line("preference")?.points).toBeCloseTo(
      2 * Math.log(1.6),
    );
    expect(score([at(0, "lunch", "lunch-2")]).line("preference")?.points).toBeCloseTo(
      2 * Math.log(0.4),
    );
  });
});

describe("worsenedGoals", () => {
  it("lists goals met before but not after", () => {
    const { at, score } = scorer();
    const before = score([at(0, "lunch", "lunch-4"), at(3, "lunch", "lunch-8")]).result;
    const after = score([at(0, "lunch", "lunch-4"), at(3, "lunch", "lunch-1")]).result;
    expect(worsenedGoals(before, after)).toEqual(["fish_target"]);
    expect(worsenedGoals(after, before)).toEqual([]);
  });
});

describe("goalComparison", () => {
  it("tells limits, exact targets and minimums apart", () => {
    expect(goalComparison("rice_limit")).toBe("at_most");
    expect(goalComparison("main_overuse")).toBe("at_most");
    expect(goalComparison("fish_target")).toBe("exactly");
    expect(goalComparison("iron_daily")).toBe("at_least");
  });
});
