import type { IngredientCategory, Rating, Slot } from "./enums";

/**
 * Tunable numbers of the business rules live here, in one place (BUSINESS_LOGIC
 * intro). Values marked "needs review" wait for a pediatrician/nutritionist.
 */
export interface DomainConfig {
  /** A recipe is tagged `quick` when prepMinutes <= this. (BUSINESS_LOGIC §2) */
  quickMaxPrepMinutes: number;
  /**
   * A recipe is `iron_rich` with at least `minStrong` strong sources, or at
   * least `minModerate` distinct moderate sources. (§5.2, needs review)
   */
  ironRich: { minStrong: number; minModerate: number };
}

export const DEFAULT_CONFIG: DomainConfig = {
  quickMaxPrepMinutes: 15,
  ironRich: { minStrong: 1, minModerate: 2 },
};

/** Points of the soft rules (§5). Penalties are subtracted, bonuses added. */
export interface ScoreWeights {
  mainVarietyBonus: number;
  mainVarietyPerMissing: number;
  mainOverusePerExcess: number;
  vegetableMissingPerMeal: number;
  distinctVegetablesPerMissing: number;
  distinctFruitsPerMissing: number;
  ingredientOverusePerExcess: number;
  ricePerExcess: number;
  fingerFoodMissingPerDay: number;
  ironWeeklyPerMissing: number;
  ironDailyMissingPerDay: number;
  redMeatOrLegumePerMissing: number;
  meatPerMissing: number;
  animalSourceMissingPerDay: number;
  ironVitaminCBonus: number;
  fishPerDifference: number;
  oilyFishMissing: number;
  calciumPerMissing: number;
  quickWeekdayBonus: number;
  prepMinutePenalty: number;
  toleranceBonus: number;
  /** Points per ln(candidate weight) of each meal (§8 feedback in the score). */
  preference: number;
}

export interface FeedbackConfig {
  /** Candidate weight multipliers for the latest rating within `windowDays` (§8). */
  multipliers: Record<Rating, number>;
  neverTriedMultiplier: number;
  windowDays: number;
  refusedCooldownDays: number;
  /** An ingredient is "disliked" when this many recipes with it are disliked/refused. */
  ingredientDislikeThreshold: number;
  ingredientDislikeMultiplier: number;
}

export interface PlannerConfig {
  /** Complete plans tried per generation; the best score wins (§4). */
  attempts: number;
  seedMultiplier: number;
  /** How many of the best attempts get the local-improvement step (§4 step 4b). */
  improveTopPlans: number;
  /** Local-improvement passes per plan (0 = off). */
  improvementPasses: number;
  /** §7 new-allergen rule (needs review). */
  newAllergenGapDays: number;
  newAllergenSlots: readonly Slot[];
  /** Soft targets (§5, needs review). */
  fishPerWeek: number;
  ironRichWeeklyMin: number;
  redMeatOrLegumeMin: number;
  /**
   * Meals with meat as the main food per week (§5.2). A household setting asked at onboarding,
   * not a medical number; 0 turns the goal off.
   */
  meatMealsPerWeekMin: number;
  mainVarietyMin: number;
  mainMaxPerWeek: number;
  distinctVegetablesMin: number;
  distinctFruitsMin: number;
  ingredientMaxMeals: number;
  riceMaxMeals: number;
  calciumPerDayMin: number;
  toleranceMinPerWeek: number;
  /** Household option: a loved recipe may appear twice a week (§8). */
  allowLovedTwicePerWeek: boolean;
  feedback: FeedbackConfig;
  weights: ScoreWeights;
  /** Shopping list groups in store order (§10). */
  shoppingCategoryOrder: readonly IngredientCategory[];
}

export const DEFAULT_PLANNER_CONFIG: PlannerConfig = {
  attempts: 400,
  seedMultiplier: 100003,
  improveTopPlans: 5,
  improvementPasses: 5,
  newAllergenGapDays: 3,
  newAllergenSlots: ["breakfast", "snack_am", "lunch"],
  fishPerWeek: 2,
  ironRichWeeklyMin: 7,
  redMeatOrLegumeMin: 3,
  meatMealsPerWeekMin: 5,
  mainVarietyMin: 5,
  mainMaxPerWeek: 6,
  distinctVegetablesMin: 5,
  distinctFruitsMin: 4,
  ingredientMaxMeals: 8,
  riceMaxMeals: 4,
  calciumPerDayMin: 2,
  toleranceMinPerWeek: 2,
  allowLovedTwicePerWeek: false,
  feedback: {
    multipliers: { loved: 1.6, ok: 1, disliked: 0.4, refused: 0.1 },
    neverTriedMultiplier: 1.2,
    windowDays: 60,
    refusedCooldownDays: 14,
    ingredientDislikeThreshold: 3,
    ingredientDislikeMultiplier: 0.6,
  },
  weights: {
    mainVarietyBonus: 4,
    mainVarietyPerMissing: 4,
    mainOverusePerExcess: 3,
    vegetableMissingPerMeal: 2,
    distinctVegetablesPerMissing: 2,
    distinctFruitsPerMissing: 2,
    ingredientOverusePerExcess: 1,
    ricePerExcess: 3,
    fingerFoodMissingPerDay: 3,
    ironWeeklyPerMissing: 4,
    ironDailyMissingPerDay: 8,
    redMeatOrLegumePerMissing: 3,
    meatPerMissing: 4,
    animalSourceMissingPerDay: 4,
    ironVitaminCBonus: 1,
    fishPerDifference: 6,
    oilyFishMissing: 3,
    calciumPerMissing: 1,
    quickWeekdayBonus: 1,
    prepMinutePenalty: 0.01,
    toleranceBonus: 1,
    preference: 2,
  },
  shoppingCategoryOrder: [
    "vegetable",
    "fruit",
    "dairy",
    "meat",
    "fish",
    "grain",
    "legume",
    "egg",
    "other",
  ],
};
