import { DEFAULT_PLANNER_CONFIG, type PlannerConfig } from "@/domain/config";
import type { LockedSlot, PlanItem, PlannerInput } from "@/domain/context";
import type { LocalDate } from "@/domain/dates";
import { buildCatalog } from "@/domain/derive";
import { generatePlan, type PlannerError, type PlanWarning } from "@/domain/planner";
import type { ScoreResult } from "@/domain/score";
import { loadPlannerProfile, type ProfileError } from "./babies";
import { loadIngredients, loadPlannableRecipes } from "./catalog";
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
