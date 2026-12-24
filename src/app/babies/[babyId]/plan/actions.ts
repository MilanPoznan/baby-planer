"use server";

import { randomInt } from "node:crypto";
import { refresh } from "next/cache";
import type { ProfileError } from "@/db/babies";
import {
  generateAndSavePlan,
  regeneratePlan,
  setMealLocked,
  swapPlanMeal,
  type PlanChangedError,
} from "@/db/planning";
import { loadActivePlan } from "@/db/plans";
import type { LocalDate } from "@/domain/dates";
import { SLOTS, type Slot } from "@/domain/enums";
import type { PlannerError, PlanWarning } from "@/domain/planner";
import { messages as m } from "@/i18n";
import { formatSlotDiagnosis, formatWeekDay } from "@/i18n/format";
import { isUuid, parseWeekParam } from "@/lib/params";
import { requireUser } from "@/server/auth";
import { withUser } from "@/server/db";

/** What a plan button reports back under itself. */
export type PlanActionState = {
  error?: string;
  info?: string;
  /** Heading of `details` (e.g. "these meals can't be filled"). */
  detailsTitle?: string;
  details?: string[];
};

const planPath = (babyId: string, weekStart: string) => `/babies/${babyId}/plan?week=${weekStart}`;
const FAILED: PlanActionState = { error: m.plan.failed };
/** A seed per change: stored with a new plan; the planner itself is deterministic. */
const newSeed = () => randomInt(1, 1_000_000);

function explain(
  error: ProfileError | PlannerError | PlanChangedError,
  weekStart: LocalDate,
): PlanActionState {
  switch (error.code) {
    case "BABY_NOT_FOUND":
    case "AGE_OUT_OF_RANGE":
      return { error: m.plan.errors[error.code] };
    case "PLAN_NOT_ACTIVE":
      refresh();
      return { error: m.plan.planChanged };
    case "NOT_ENOUGH_RECIPES":
      return {
        error: m.planner.errors.NOT_ENOUGH_RECIPES,
        detailsTitle: m.plan.emptySlots,
        details: error.slots.map((slot) => formatSlotDiagnosis(slot, weekStart)),
      };
    default:
      return { error: m.planner.errors[error.code] };
  }
}

const describeWarning = (warning: PlanWarning, weekStart: LocalDate) =>
  m.plan.lockedReplaced(
    `${formatWeekDay(weekStart, warning.day)} — ${m.labels.slots[warning.slot]}`,
    m.planner.rules[warning.rule],
  );

/**
 * Bound arguments of a server action come from the browser and can be changed there:
 * check their shape here, row level security checks that the plan is the user's.
 */
function validMeal(planId: string, weekStart: string, day: number, slot: string) {
  const week = parseWeekParam(weekStart);
  const ok =
    isUuid(planId) &&
    Number.isInteger(day) &&
    day >= 0 &&
    day <= 6 &&
    SLOTS.includes(slot as Slot) &&
    week !== null;
  return ok ? { week, slot: slot as Slot } : null;
}

/** Makes the first plan of a baby's week; never replaces one (the other parent may have made it). */
export async function createPlan(babyId: string, weekStart: string): Promise<PlanActionState> {
  const user = await requireUser(planPath(babyId, weekStart));
  const week = parseWeekParam(weekStart);
  if (!isUuid(babyId) || !week) return FAILED;
  let result;
  try {
    result = await withUser(user, async (tx) => {
      if (await loadActivePlan(tx, babyId, week)) return null;
      return generateAndSavePlan(tx, {
        babyId,
        weekStart: week,
        seed: newSeed(),
        generatedBy: user.id,
      });
    });
  } catch (error) {
    console.error("createPlan failed", error);
    return FAILED;
  }
  if (result && !result.ok) return explain(result.error, week);
  refresh();
  return {};
}

/** Replaces one meal (§4.6) and says what changed and whether a weekly goal was lost. */
export async function swapMeal(
  babyId: string,
  weekStart: string,
  planId: string,
  day: number,
  slot: string,
): Promise<PlanActionState> {
  const user = await requireUser(planPath(babyId, weekStart));
  const meal = validMeal(planId, weekStart, day, slot);
  if (!meal) return FAILED;
  let result;
  try {
    result = await withUser(user, (tx) =>
      swapPlanMeal(tx, { planId, day, slot: meal.slot, seed: newSeed(), changedBy: user.id }),
    );
  } catch (error) {
    console.error("swapMeal failed", error);
    return FAILED;
  }
  if (!result.ok) {
    if (result.error.code === "MEAL_LOCKED") return { error: m.plan.mealLocked };
    if (result.error.code === "NO_ALTERNATIVE") {
      return {
        error: m.planner.errors.NO_ALTERNATIVE,
        details: [formatSlotDiagnosis(result.error.diagnosis, meal.week)],
      };
    }
    return explain(result.error, meal.week);
  }
  refresh();
  const goals =
    result.worsened.length === 0
      ? m.plan.goalsKept
      : m.plan.goalsWorsened(result.worsened.map((rule) => m.planner.goals[rule]).join(", "));
  return { info: `${m.plan.swapped(result.previous.name, result.next.name)} ${goals}` };
}

/** Locks or unlocks one meal; a locked meal stays when the week is made again. */
export async function setMealLock(
  babyId: string,
  weekStart: string,
  planId: string,
  day: number,
  slot: string,
  locked: boolean,
): Promise<PlanActionState> {
  const user = await requireUser(planPath(babyId, weekStart));
  const meal = validMeal(planId, weekStart, day, slot);
  if (!meal || typeof locked !== "boolean") return FAILED;
  let result;
  try {
    result = await withUser(user, (tx) =>
      setMealLocked(tx, { planId, day, slot: meal.slot, locked, changedBy: user.id }),
    );
  } catch (error) {
    console.error("setMealLock failed", error);
    return FAILED;
  }
  if (!result.ok) return explain(result.error, meal.week);
  refresh();
  return {};
}

/** Makes the week again (§4.7): locked meals stay, the current plan is archived. */
export async function regenerateWeek(
  babyId: string,
  weekStart: string,
  planId: string,
): Promise<PlanActionState> {
  const user = await requireUser(planPath(babyId, weekStart));
  const week = parseWeekParam(weekStart);
  if (!isUuid(planId) || !week) return FAILED;
  let result;
  try {
    result = await withUser(user, (tx) =>
      regeneratePlan(tx, { planId, seed: newSeed(), generatedBy: user.id }),
    );
  } catch (error) {
    console.error("regenerateWeek failed", error);
    return FAILED;
  }
  if (!result.ok) return explain(result.error, week);
  refresh();
  return {
    info: m.plan.regenerated,
    details: result.warnings.map((warning) => describeWarning(warning, week)),
  };
}
