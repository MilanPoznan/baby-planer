"use server";

import { randomInt } from "node:crypto";
import { refresh } from "next/cache";
import type { ProfileError } from "@/db/babies";
import { generateAndSavePlan } from "@/db/planning";
import { loadActivePlan } from "@/db/plans";
import type { PlannerError } from "@/domain/planner";
import { messages as m } from "@/i18n";
import { formatSlotDiagnosis } from "@/i18n/format";
import { isUuid, parseWeekParam } from "@/lib/params";
import { requireUser } from "@/server/auth";
import { withUser } from "@/server/db";

export type CreatePlanState = {
  error?: string;
  /** Why each empty meal could not be filled (NOT_ENOUGH_RECIPES). */
  emptySlots?: string[];
};

function explain(error: ProfileError | PlannerError, weekStart: string): CreatePlanState {
  switch (error.code) {
    case "BABY_NOT_FOUND":
    case "AGE_OUT_OF_RANGE":
      return { error: m.plan.errors[error.code] };
    case "NOT_ENOUGH_RECIPES":
      return {
        error: m.planner.errors.NOT_ENOUGH_RECIPES,
        emptySlots: error.slots.map((slot) => formatSlotDiagnosis(slot, weekStart)),
      };
    default:
      return { error: m.planner.errors[error.code] };
  }
}

/**
 * Makes the first plan of a baby's week. The seed is random and stored with the plan, so the
 * same plan can be made again (the planner itself is deterministic).
 */
export async function createPlan(babyId: string, weekStart: string): Promise<CreatePlanState> {
  const user = await requireUser(`/babies/${babyId}/plan?week=${weekStart}`);
  const week = parseWeekParam(weekStart);
  if (!isUuid(babyId) || !week) return { error: m.plan.failed };
  let result;
  try {
    result = await withUser(user, async (tx) => {
      // The other parent may have made it in the meantime: this button never replaces a plan.
      if (await loadActivePlan(tx, babyId, week)) return null;
      return generateAndSavePlan(tx, {
        babyId,
        weekStart: week,
        seed: randomInt(1, 1_000_000),
        generatedBy: user.id,
      });
    });
  } catch (error) {
    console.error("createPlan failed", error);
    return { error: m.plan.failed };
  }
  if (result && !result.ok) return explain(result.error, week);
  refresh();
  return {};
}
