import { DEFAULT_CONFIG, DEFAULT_PLANNER_CONFIG, type PlannerConfig } from "./config";
import { addDays, daysBetween, type LocalDate } from "./dates";
import { deriveRecipeFacts, type Catalog, type RecipeFacts } from "./derive";
import type { Allergen, AllergenStatus, IngredientCategory, Rating, Slot, StageKey } from "./enums";
import type { Rule } from "./rules";
import type { Recipe } from "./schemas";
import { STAGE_CONFIGS, type StageConfig } from "./stages";

export interface PlanItem {
  /** 0 = Monday … 6 = Sunday */
  day: number;
  slot: Slot;
  recipe: string;
  locked: boolean;
}

export interface LockedSlot {
  day: number;
  slot: Slot;
  recipe: string;
}

export interface FeedbackEntry {
  recipe: string;
  rating: Rating;
  givenOn: LocalDate;
}

/** Everything the planner needs; the caller resolves visibility, stage and "today". */
export interface PlannerInput {
  /** Recipes visible to the household (system + own, active only). */
  recipes: readonly Recipe[];
  catalog: Catalog;
  /** Effective stage (manual override already applied). */
  stage: StageKey;
  /** Age in full months on `weekStart`. */
  ageMonths: number;
  /** Monday of the planned week. */
  weekStart: LocalDate;
  seed: number;
  /** Missing allergens are `unknown`. */
  allergenStatus?: Partial<Record<Allergen, AllergenStatus>>;
  /** Most recent date a new allergen was introduced (from the introduction log). */
  lastAllergenIntroducedOn?: LocalDate | null;
  allergenIntroductionPaused?: boolean;
  excludedIngredients?: readonly string[];
  feedback?: readonly FeedbackEntry[];
  locked?: readonly LockedSlot[];
  config?: PlannerConfig;
}

/** Per-recipe facts precomputed once per planner run. */
export interface RecipeInfo {
  recipe: Recipe;
  facts: RecipeFacts;
  /** Distinct ingredient slugs. */
  ingredients: string[];
  vegetables: string[];
  fruits: string[];
  /** Ingredients that count toward "same ingredient in too many meals" (not oil/spices). */
  trackedIngredients: string[];
  limitedIngredients: { slug: string; limit: number }[];
  hasVegetable: boolean;
  rice: boolean;
  redMeatOrLegume: boolean;
  /** Has meat, fish or egg (§5.2: one of them every day). */
  animalSource: boolean;
  /** Derived allergens with status `unknown` (new for this baby). */
  newAllergens: Allergen[];
  /** First slot-independent hard rule this recipe breaks, or null. */
  safety: Rule | null;
  /** Candidate weight from feedback (§8). */
  weight: number;
  lovedRecently: boolean;
  /** Date of the latest rating when it is `refused` (cooldown start). */
  refusedOn: LocalDate | null;
}

export interface PlannerContext {
  input: PlannerInput;
  config: PlannerConfig;
  stage: StageConfig;
  infos: RecipeInfo[];
  bySlug: ReadonlyMap<string, RecipeInfo>;
  statusOf: (allergen: Allergen) => AllergenStatus;
  /** Days from the last allergen introduction to weekStart, or null. */
  lastIntroductionOffset: number | null;
  fishTarget: number;
  oilyFishAvailable: boolean;
}

/** Statuses that keep an allergen out of every plan (§3, §7). */
export const BLOCKING_STATUSES: readonly AllergenStatus[] = ["avoid", "reaction"];
const ANIMAL_SOURCES: readonly IngredientCategory[] = ["meat", "fish", "egg"];

function latestFeedback(entries: readonly FeedbackEntry[]): FeedbackEntry | undefined {
  let latest: FeedbackEntry | undefined;
  for (const entry of entries) {
    if (!latest || daysBetween(latest.givenOn, entry.givenOn) >= 0) latest = entry;
  }
  return latest;
}

export function prepareContext(input: PlannerInput): PlannerContext {
  const config = input.config ?? DEFAULT_PLANNER_CONFIG;
  const fb = config.feedback;
  const statusOf = (allergen: Allergen) => input.allergenStatus?.[allergen] ?? "unknown";
  const excluded = new Set(input.excludedIngredients ?? []);
  const weekEnd = addDays(input.weekStart, 6);

  // Feedback known at planning time: ratings given up to the end of the planned week.
  const feedbackByRecipe = new Map<string, FeedbackEntry[]>();
  for (const entry of input.feedback ?? []) {
    if (daysBetween(entry.givenOn, weekEnd) < 0) continue;
    feedbackByRecipe.set(entry.recipe, [...(feedbackByRecipe.get(entry.recipe) ?? []), entry]);
  }
  const recentRating = (slug: string): { latest?: FeedbackEntry; recent: boolean } => {
    const latest = latestFeedback(feedbackByRecipe.get(slug) ?? []);
    const recent = !!latest && daysBetween(latest.givenOn, input.weekStart) <= fb.windowDays;
    return { latest, recent };
  };

  // Canonical order (by slug, code units): the plan depends on the set of recipes,
  // not on the order the caller (e.g. a database query) happens to return them in.
  const recipes = [...input.recipes].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const base = recipes.map((recipe) => {
    const facts = deriveRecipeFacts(recipe, input.catalog, DEFAULT_CONFIG);
    const ingredients = [...new Set(recipe.ingredients.map((i) => i.ingredient))];
    const catalogEntries = ingredients.map((slug) => input.catalog.get(slug)!);
    return { recipe, facts, ingredients, catalogEntries };
  });

  // Ingredient-level dislike (§8): 3+ disliked/refused recipes share an ingredient.
  const dislikedPerIngredient = new Map<string, number>();
  for (const { recipe, catalogEntries } of base) {
    const { latest, recent } = recentRating(recipe.slug);
    if (!recent || (latest?.rating !== "disliked" && latest?.rating !== "refused")) continue;
    for (const entry of catalogEntries.filter((i) => i.category !== "other")) {
      dislikedPerIngredient.set(entry.slug, (dislikedPerIngredient.get(entry.slug) ?? 0) + 1);
    }
  }

  const infos = base.map(({ recipe, facts, ingredients, catalogEntries }): RecipeInfo => {
    const newAllergens = facts.allergens.filter((a) => statusOf(a) === "unknown");

    let safety: Rule | null = null;
    if (!recipe.stages.some((s) => s.stage === input.stage)) safety = "stage";
    else if (facts.allergens.some((a) => BLOCKING_STATUSES.includes(statusOf(a))))
      safety = "allergen";
    else if (ingredients.some((slug) => excluded.has(slug))) safety = "excluded_ingredient";
    else if (facts.minAgeMonths > input.ageMonths) safety = "age";
    else if (facts.blockedIngredients.length > 0) safety = "blocked";
    else if (newAllergens.length > 0 && input.allergenIntroductionPaused)
      safety = "new_allergen_paused";
    else if (newAllergens.length > 1) safety = "new_allergen_multiple";

    const { latest, recent } = recentRating(recipe.slug);
    let weight = latest ? 1 : fb.neverTriedMultiplier;
    if (latest && recent) weight *= fb.multipliers[latest.rating];
    if (
      ingredients.some(
        (slug) => (dislikedPerIngredient.get(slug) ?? 0) >= fb.ingredientDislikeThreshold,
      )
    ) {
      weight *= fb.ingredientDislikeMultiplier;
    }

    return {
      recipe,
      facts,
      ingredients,
      vegetables: catalogEntries.filter((i) => i.category === "vegetable").map((i) => i.slug),
      fruits: catalogEntries.filter((i) => i.category === "fruit").map((i) => i.slug),
      trackedIngredients: catalogEntries.filter((i) => i.category !== "other").map((i) => i.slug),
      limitedIngredients: catalogEntries
        .filter((i) => i.limitPerWeek !== null)
        .map((i) => ({ slug: i.slug, limit: i.limitPerWeek as number })),
      hasVegetable: catalogEntries.some((i) => i.category === "vegetable"),
      rice: catalogEntries.some((i) => i.riceProduct),
      redMeatOrLegume:
        recipe.main === "legume" ||
        catalogEntries.some((i) => i.category === "meat" && i.ironSource === "strong"),
      animalSource: catalogEntries.some((i) => ANIMAL_SOURCES.includes(i.category)),
      newAllergens,
      safety,
      weight,
      lovedRecently: recent && latest?.rating === "loved",
      refusedOn: latest?.rating === "refused" ? latest.givenOn : null,
    };
  });

  const fishBlocked = BLOCKING_STATUSES.includes(statusOf("fish"));
  return {
    input,
    config,
    stage: STAGE_CONFIGS[input.stage],
    infos,
    bySlug: new Map(infos.map((info) => [info.recipe.slug, info])),
    statusOf,
    lastIntroductionOffset: input.lastAllergenIntroducedOn
      ? daysBetween(input.lastAllergenIntroducedOn, input.weekStart)
      : null,
    fishTarget: fishBlocked ? 0 : config.fishPerWeek,
    oilyFishAvailable: infos.some(
      (i) => i.safety === null && i.recipe.main === "fish" && i.facts.omega3,
    ),
  };
}
