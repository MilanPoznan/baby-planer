import { DEFAULT_PLANNER_CONFIG, type PlannerConfig } from "@/domain/config";
import type { LockedSlot, PlanItem, PlannerInput } from "@/domain/context";
import type { LocalDate } from "@/domain/dates";
import { buildCatalog, deriveRecipeFacts } from "@/domain/derive";
import type { Allergen, AllergenStatus, Slot } from "@/domain/enums";
import { markPlanAllergens } from "@/domain/plan-marks";
import { generatePlan, type PlannerError, type PlanWarning } from "@/domain/planner";
import type { ScoreLine, ScoreResult } from "@/domain/score";
import { loadPlannerProfile, type ProfileError } from "./babies";
import {
  loadIngredients,
  loadIngredientsBySlugs,
  loadPlannableRecipes,
  loadRecipesByIds,
} from "./catalog";
import type { Db } from "./client";
import { loadActivePlan, savePlan } from "./plans";

/** Use cases that combine the repository with the (pure) planner. */

export type PlannerInputResult =
  { ok: true; householdId: string; input: PlannerInput } | { ok: false; error: ProfileError };

/** The full planner input for a baby and week, read from the database. */
export async function loadPlannerInput(
  db: Db,
  options: {
    babyId: string;
    weekStart: LocalDate;
    seed: number;
    config?: PlannerConfig;
    locked?: readonly LockedSlot[];
  },
): Promise<PlannerInputResult> {
  const profile = await loadPlannerProfile(db, options.babyId, options.weekStart);
  if (!profile.ok) return profile;
  const recipes = (await loadPlannableRecipes(db, profile.householdId)).map((r) => r.recipe);
  const catalog = buildCatalog(await loadIngredients(db, profile.householdId));
  // A locked recipe that is no longer plannable (archived, deleted) is dropped and replaced.
  const plannable = new Set(recipes.map((r) => r.slug));
  return {
    ok: true,
    householdId: profile.householdId,
    input: {
      ...profile.profile,
      recipes,
      catalog,
      weekStart: options.weekStart,
      seed: options.seed,
      // The baby's setting is part of the config, so it is stored with the plan (reproducible).
      config: options.config ?? {
        ...DEFAULT_PLANNER_CONFIG,
        meatMealsPerWeekMin: profile.meatMealsPerWeek,
      },
      locked: (options.locked ?? []).filter((l) => plannable.has(l.recipe)),
    },
  };
}

export type PlanFromDbResult =
  | { ok: true; planId: string; items: PlanItem[]; score: ScoreResult; warnings: PlanWarning[] }
  | { ok: false; error: ProfileError | PlannerError; warnings: PlanWarning[] };

/**
 * Generates the week's plan from the database and saves it as the active plan.
 * Regenerating a week keeps the locked slots of its current plan (§4.7).
 */
export async function generateAndSavePlan(
  db: Db,
  options: {
    babyId: string;
    weekStart: LocalDate;
    seed: number;
    config?: PlannerConfig;
    generatedBy?: string | null;
  },
): Promise<PlanFromDbResult> {
  const current = await loadActivePlan(db, options.babyId, options.weekStart);
  const locked = (current?.items ?? [])
    .filter((i) => i.locked)
    .map(({ day, slot, recipe }) => ({ day, slot, recipe }));
  const loaded = await loadPlannerInput(db, { ...options, locked });
  if (!loaded.ok) return { ok: false, error: loaded.error, warnings: [] };

  const result = generatePlan(loaded.input);
  if (!result.ok) return result;
  const planId = await savePlan(db, {
    householdId: loaded.householdId,
    babyId: options.babyId,
    weekStart: options.weekStart,
    stage: loaded.input.stage,
    seed: options.seed,
    config: loaded.input.config ?? DEFAULT_PLANNER_CONFIG,
    score: result.score,
    items: result.items,
    generatedBy: options.generatedBy ?? null,
  });
  return {
    ok: true,
    planId,
    items: result.items,
    score: result.score,
    warnings: result.warnings,
  };
}

export interface WeekPlanMeal {
  day: number;
  slot: Slot;
  recipe: { slug: string; name: string; prepMinutes: number };
  locked: boolean;
  /** Allergens the baby has not eaten yet (offered for the first time). */
  newAllergens: Allergen[];
  /** Allergens marked "avoid" or "reaction" after the plan was made: the meal must not be served. */
  blockedAllergens: Allergen[];
}

export interface WeekPlan {
  id: string;
  /** Ordered by day, then slot (breakfast … dinner). */
  meals: WeekPlanMeal[];
  /** Each new allergen and the first day it is offered. */
  firstOffered: { allergen: Allergen; day: number }[];
  /** The week's goals as scored when the plan was made (bonuses without a target left out). */
  goals: ScoreLine[];
}

/**
 * The active plan of a baby's week as the plan screen shows it, or null when the week has no
 * plan yet. Allergen marks use the baby's current statuses, so a later change shows up at once.
 */
export async function loadWeekPlan(
  db: Db,
  baby: { id: string; statuses: Partial<Record<Allergen, AllergenStatus>> },
  weekStart: LocalDate,
): Promise<WeekPlan | null> {
  const plan = await loadActivePlan(db, baby.id, weekStart);
  if (!plan) return null;
  // By id, not "plannable": a recipe archived after the plan was made still shows.
  const records = await loadRecipesByIds(db, [...new Set(plan.items.map((i) => i.recipeId))]);
  const recipes = new Map(records.map((r) => [r.recipe.slug, r.recipe]));
  const catalog = buildCatalog(
    await loadIngredientsBySlugs(
      db,
      records.flatMap((r) => r.recipe.ingredients.map((i) => i.ingredient)),
    ),
  );
  const meals = plan.items.map((item) => {
    const recipe = recipes.get(item.recipe)!;
    return { item, recipe, allergens: deriveRecipeFacts(recipe, catalog).allergens };
  });
  const marks = markPlanAllergens(
    meals.map(({ item, allergens }) => ({ day: item.day, allergens })),
    baby.statuses,
  );
  return {
    id: plan.id,
    meals: meals.map(({ item, recipe }, index) => ({
      day: item.day,
      slot: item.slot,
      recipe: { slug: recipe.slug, name: recipe.name, prepMinutes: recipe.prepMinutes },
      locked: item.locked,
      ...marks.meals[index]!,
    })),
    firstOffered: marks.firstOffered,
    goals: plan.score.lines.filter((line) => line.met !== null),
  };
}
