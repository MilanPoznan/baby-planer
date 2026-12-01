import { DEFAULT_PLANNER_CONFIG, type PlannerConfig } from "../config";
import type { PlannerInput } from "../context";
import { buildCatalog } from "../derive";
import { ALLERGENS, type Allergen, type AllergenStatus, type Main, type MealType } from "../enums";
import type { Recipe } from "../schemas";
import { FIXTURE_INGREDIENTS, ingredient, recipe } from "./catalog";

export const PLANNER_INGREDIENTS = [
  ...FIXTURE_INGREDIENTS,
  ingredient({ slug: "oslic", category: "fish", allergens: ["fish"] }),
  ingredient({ slug: "tuna", category: "fish", allergens: ["fish"], limitPerWeek: 1 }),
  ingredient({ slug: "sargarepa", category: "vegetable", defaultUnit: "pcs" }),
  ingredient({ slug: "tofu", category: "legume", allergens: ["soy"], ironSource: "moderate" }),
  ingredient({ slug: "pirinac", category: "grain", riceProduct: true }),
  ingredient({ slug: "kikiriki-puter", allergens: ["peanut"] }),
];
export const PLANNER_CATALOG = buildCatalog(PLANNER_INGREDIENTS);

const MAIN_INGREDIENTS: Record<Main, string[]> = {
  grain: ["ovsene-pahuljice", "banana"],
  egg: ["jaja", "spanac"],
  dairy: ["jogurt", "banana"],
  fruit: ["banana", "jabuka"],
  meat: ["junetina", "paprika"],
  legume: ["tofu", "sargarepa"],
  vegetable: ["spanac", "paprika"],
  fish: ["losos", "sargarepa"],
};

export const uses = (...slugs: string[]) =>
  slugs.map((slug) => ({ ingredient: slug, amount: 10, unit: "g" as const }));

function make(mealType: MealType, mains: Main[]): Recipe[] {
  return mains.map((main, i) =>
    recipe({
      slug: `${mealType}-${i + 1}`,
      mealTypes: [mealType],
      main,
      prepMinutes: 10,
      fingerFood: i % 2 === 0,
      ingredients: uses(...MAIN_INGREDIENTS[main]),
    }),
  );
}

/** 8 recipes per meal type: enough to fill a week under all hard rules. */
export const PLANNER_RECIPES: Recipe[] = [
  ...make("breakfast", ["grain", "egg", "dairy", "fruit", "grain", "egg", "dairy", "fruit"]),
  ...make("lunch", ["meat", "legume", "vegetable", "fish", "meat", "legume", "vegetable", "fish"]),
  ...make("dinner", ["egg", "grain", "dairy", "vegetable", "egg", "grain", "dairy", "vegetable"]),
  ...make("snack", ["fruit", "dairy", "fruit", "dairy", "fruit", "dairy", "fruit", "dairy"]),
];

/** Fewer attempts keep unit tests fast; the real config is covered by seed property tests. */
export const LIGHT_CONFIG: PlannerConfig = {
  ...DEFAULT_PLANNER_CONFIG,
  attempts: 12,
  improveTopPlans: 2,
  improvementPasses: 2,
};

export const ALL_INTRODUCED = Object.fromEntries(
  ALLERGENS.map((a) => [a, "introduced_ok"]),
) as Record<Allergen, AllergenStatus>;

/** A Monday. */
export const WEEK_START = "2026-12-07";

export function plannerInput(overrides: Partial<PlannerInput> = {}): PlannerInput {
  return {
    recipes: PLANNER_RECIPES,
    catalog: PLANNER_CATALOG,
    stage: "12_18",
    ageMonths: 14,
    weekStart: WEEK_START,
    seed: 1,
    allergenStatus: ALL_INTRODUCED,
    config: LIGHT_CONFIG,
    ...overrides,
  };
}

export const extraRecipe = (
  slug: string,
  overrides: Partial<Recipe> & { ingredients: Recipe["ingredients"] },
) => recipe({ slug, mealTypes: ["lunch"], main: "meat", prepMinutes: 10, ...overrides });

/** Two extra lunches and dinners, for tests that exclude some of the base recipes. */
export const SPARE_MEALS: Recipe[] = [
  extraRecipe("lunch-9", { main: "vegetable", ingredients: uses("paprika", "sargarepa") }),
  extraRecipe("lunch-10", { main: "meat", ingredients: uses("junetina", "sargarepa") }),
  extraRecipe("dinner-9", {
    mealTypes: ["dinner"],
    main: "grain",
    ingredients: uses("testenina", "paprika"),
  }),
  extraRecipe("dinner-10", {
    mealTypes: ["dinner"],
    main: "dairy",
    ingredients: uses("jogurt", "jabuka"),
  }),
];
