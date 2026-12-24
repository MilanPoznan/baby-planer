import { DEFAULT_PLANNER_CONFIG, type PlannerConfig } from "@/domain/config";
import type { LockedSlot, PlanItem, PlannerInput } from "@/domain/context";
import type { LocalDate } from "@/domain/dates";
import { buildCatalog, deriveRecipeFacts } from "@/domain/derive";
import type { Allergen, AllergenStatus, Slot } from "@/domain/enums";
import { markPlanAllergens } from "@/domain/plan-marks";
import {
  explainPlan,
  generatePlan,
  swapSlot,
  type PlannerError,
  type PlanWarning,
} from "@/domain/planner";
import type { SlotDiagnosis } from "@/domain/rules";
import type { ScoreLine, ScoreResult, ScoreRule } from "@/domain/score";
import { loadPlannerProfile, type ProfileError } from "./babies";
import {
  loadIngredients,
  loadIngredientsBySlugs,
  loadPlannableRecipes,
  loadRecipesByIds,
} from "./catalog";
import type { Db } from "./client";
import { syncShoppingList } from "./shopping";
import {
  loadActivePlan,
  loadPlan,
  savePlan,
  setPlanScore,
  updatePlanItem,
  type StoredPlan,
} from "./plans";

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
 * Generates the week's plan from the database and saves it as the active plan, with its
 * shopping list (§10). Regenerating a week keeps the locked slots of its current plan (§4.7)
 * and its shopping list (checked and manual items).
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
  await syncShoppingList(db, planId);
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

/** The plan changed since the screen was shown (the other parent regenerated the week). */
export type PlanChangedError = { code: "PLAN_NOT_ACTIVE" };

/** The plan if it is still the active plan of its week, else null. */
async function loadActivePlanById(db: Db, planId: string): Promise<StoredPlan | null> {
  const stored = await loadPlan(db, planId);
  return stored?.status === "active" ? stored : null;
}

function itemAt(stored: StoredPlan, day: number, slot: Slot) {
  const item = stored.items.find((i) => i.day === day && i.slot === slot);
  if (!item) throw new Error(`Plan ${stored.id} has no meal at ${day}-${slot}`);
  return item;
}

export type SwapMealResult =
  | {
      ok: true;
      previous: { slug: string; name: string };
      next: { slug: string; name: string };
      /** Weekly goals met before the swap but not after (empty: every goal is kept). */
      worsened: ScoreRule[];
    }
  | {
      ok: false;
      error:
        | PlanChangedError
        | ProfileError
        | { code: "MEAL_LOCKED" }
        | { code: "NO_ALTERNATIVE"; diagnosis: SlotDiagnosis };
    };

/**
 * Replaces one meal of the active plan (§4.6): same hard rules, given the rest of the week,
 * with the config the plan was made with. The previous recipe is remembered, the plan's
 * score is stored again (the goals on the plan screen stay true) and the shopping list follows.
 */
export async function swapPlanMeal(
  db: Db,
  options: { planId: string; day: number; slot: Slot; seed: number; changedBy?: string | null },
): Promise<SwapMealResult> {
  const stored = await loadActivePlanById(db, options.planId);
  if (!stored) return { ok: false, error: { code: "PLAN_NOT_ACTIVE" } };
  if (itemAt(stored, options.day, options.slot).locked)
    return { ok: false, error: { code: "MEAL_LOCKED" } };
  const loaded = await loadPlannerInput(db, {
    babyId: stored.babyId,
    weekStart: stored.weekStart,
    seed: stored.seed,
    config: stored.config,
  });
  if (!loaded.ok) return loaded;

  const items = stored.items.map(({ day, slot, recipe, locked }) => ({
    day,
    slot,
    recipe,
    locked,
  }));
  const swap = swapSlot(loaded.input, items, options.day, options.slot, options.seed);
  if (!swap.ok) return swap;
  await updatePlanItem(
    db,
    stored.id,
    options.day,
    options.slot,
    { recipe: swap.next },
    options.changedBy ?? null,
  );
  await setPlanScore(db, stored.id, explainPlan(loaded.input, swap.items).score);
  await syncShoppingList(db, stored.id);
  const named = (slug: string) => ({
    slug,
    name: loaded.input.recipes.find((r) => r.slug === slug)!.name,
  });
  return {
    ok: true,
    previous: named(swap.previous),
    next: named(swap.next),
    worsened: swap.worsened,
  };
}

/** Locks or unlocks one meal of the active plan (a locked meal stays when the week is regenerated). */
export async function setMealLocked(
  db: Db,
  options: { planId: string; day: number; slot: Slot; locked: boolean; changedBy?: string | null },
): Promise<{ ok: true } | { ok: false; error: PlanChangedError }> {
  const stored = await loadActivePlanById(db, options.planId);
  if (!stored) return { ok: false, error: { code: "PLAN_NOT_ACTIVE" } };
  itemAt(stored, options.day, options.slot);
  await updatePlanItem(
    db,
    stored.id,
    options.day,
    options.slot,
    { locked: options.locked },
    options.changedBy ?? null,
  );
  return { ok: true };
}

/**
 * Makes the week's plan again (§4.7): locked meals stay, the rest is planned anew with a new
 * seed; the current plan is archived. Refused when the plan is no longer the active one.
 */
export async function regeneratePlan(
  db: Db,
  options: { planId: string; seed: number; generatedBy?: string | null },
): Promise<PlanFromDbResult | { ok: false; error: PlanChangedError; warnings: [] }> {
  const stored = await loadActivePlanById(db, options.planId);
  if (!stored) return { ok: false, error: { code: "PLAN_NOT_ACTIVE" }, warnings: [] };
  return generateAndSavePlan(db, {
    babyId: stored.babyId,
    weekStart: stored.weekStart,
    seed: options.seed,
    generatedBy: options.generatedBy ?? null,
  });
}
