import { and, asc, eq, inArray } from "drizzle-orm";
import type { PlannerConfig } from "@/domain/config";
import type { PlanItem } from "@/domain/context";
import type { LocalDate } from "@/domain/dates";
import type { ItemStatus, Slot, StageKey } from "@/domain/enums";
import type { ScoreResult } from "@/domain/score";
import type { Db } from "./client";
import { plan, planItem, recipe, shoppingItem, type PLAN_STATUSES } from "./schema";

/** Weekly plans: domain plan ↔ `plan` + `plan_item` rows. */

export type PlanStatus = (typeof PLAN_STATUSES)[number];

export interface StoredPlanItem extends PlanItem {
  id: string;
  recipeId: string;
  status: ItemStatus;
  note: string | null;
  /** Recipe slug this slot had before the last swap. */
  swappedFrom: string | null;
}

export interface StoredPlan {
  id: string;
  householdId: string;
  babyId: string;
  weekStart: LocalDate;
  stage: StageKey;
  seed: number;
  config: PlannerConfig;
  score: ScoreResult;
  status: PlanStatus;
  /** Ordered by day, then slot (breakfast … dinner). */
  items: StoredPlanItem[];
}

export interface NewPlan {
  householdId: string;
  babyId: string;
  weekStart: LocalDate;
  stage: StageKey;
  seed: number;
  config: PlannerConfig;
  score: ScoreResult;
  items: readonly PlanItem[];
  generatedBy?: string | null;
}

async function recipeIdsBySlug(db: Db, slugs: readonly string[]): Promise<Map<string, string>> {
  const rows = await db
    .select({ id: recipe.id, slug: recipe.slug })
    .from(recipe)
    .where(inArray(recipe.slug, [...new Set(slugs)]));
  return new Map(rows.map((r) => [r.slug, r.id]));
}

/**
 * Saves a generated plan as the active plan of that baby and week.
 * The previous active plan of the same week (if any) is archived, not deleted.
 */
export async function savePlan(db: Db, input: NewPlan): Promise<string> {
  return db.transaction(async (tx) => {
    const ids = await recipeIdsBySlug(
      tx,
      input.items.map((i) => i.recipe),
    );
    const recipeId = (slug: string) => {
      const id = ids.get(slug);
      if (!id) throw new Error(`Unknown recipe "${slug}" in plan`);
      return id;
    };

    const replaced = await tx
      .update(plan)
      .set({ status: "archived" })
      .where(
        and(
          eq(plan.babyId, input.babyId),
          eq(plan.weekStart, input.weekStart),
          eq(plan.status, "active"),
        ),
      )
      .returning({ id: plan.id });
    const [row] = await tx
      .insert(plan)
      .values({
        householdId: input.householdId,
        babyId: input.babyId,
        weekStart: input.weekStart,
        stage: input.stage,
        seed: input.seed,
        configSnapshot: input.config,
        score: input.score.total,
        scoreBreakdown: input.score.lines,
        generatedBy: input.generatedBy ?? null,
      })
      .returning({ id: plan.id });
    const planId = row!.id;
    if (input.items.length > 0) {
      await tx.insert(planItem).values(
        input.items.map((item) => ({
          planId,
          day: item.day,
          slot: item.slot,
          recipeId: recipeId(item.recipe),
          locked: item.locked,
          lastChangedBy: input.generatedBy ?? null,
        })),
      );
    }
    // The week's shopping list moves to the new plan, so checked and manual items stay (§10);
    // the next sync flags what the new plan no longer needs.
    if (replaced.length > 0) {
      await tx
        .update(shoppingItem)
        .set({ planId })
        .where(
          inArray(
            shoppingItem.planId,
            replaced.map((r) => r.id),
          ),
        );
    }
    return planId;
  });
}

export async function loadPlan(db: Db, planId: string): Promise<StoredPlan | null> {
  const [row] = await db.select().from(plan).where(eq(plan.id, planId));
  if (!row) return null;
  const items = await db
    .select({ item: planItem, slug: recipe.slug })
    .from(planItem)
    .innerJoin(recipe, eq(recipe.id, planItem.recipeId))
    .where(eq(planItem.planId, planId))
    .orderBy(asc(planItem.day), asc(planItem.slot));
  const previousIds = items.flatMap(({ item }) =>
    item.swappedFromRecipeId ? [item.swappedFromRecipeId] : [],
  );
  const previousSlugs =
    previousIds.length === 0
      ? new Map<string, string>()
      : new Map(
          (
            await db
              .select({ id: recipe.id, slug: recipe.slug })
              .from(recipe)
              .where(inArray(recipe.id, previousIds))
          ).map((r) => [r.id, r.slug]),
        );

  return {
    id: row.id,
    householdId: row.householdId,
    babyId: row.babyId,
    weekStart: row.weekStart,
    stage: row.stage,
    seed: row.seed,
    config: row.configSnapshot,
    score: { total: row.score, lines: row.scoreBreakdown },
    status: row.status,
    items: items.map(({ item, slug }) => ({
      id: item.id,
      day: item.day,
      slot: item.slot,
      recipe: slug,
      recipeId: item.recipeId,
      locked: item.locked,
      status: item.status,
      note: item.note,
      swappedFrom: item.swappedFromRecipeId
        ? (previousSlugs.get(item.swappedFromRecipeId) ?? null)
        : null,
    })),
  };
}

export async function loadActivePlan(
  db: Db,
  babyId: string,
  weekStart: LocalDate,
): Promise<StoredPlan | null> {
  const [row] = await db
    .select({ id: plan.id })
    .from(plan)
    .where(and(eq(plan.babyId, babyId), eq(plan.weekStart, weekStart), eq(plan.status, "active")));
  return row ? loadPlan(db, row.id) : null;
}

export interface PlanItemChange {
  locked?: boolean;
  status?: ItemStatus;
  note?: string | null;
  /** New recipe slug (a swap); the previous recipe is remembered in `swapped_from_recipe_id`. */
  recipe?: string;
}

/** Changes one slot of a plan (lock, cooked/skipped, note, or a swapped recipe). */
export async function updatePlanItem(
  db: Db,
  planId: string,
  day: number,
  slot: Slot,
  change: PlanItemChange,
  changedBy: string | null = null,
) {
  await db.transaction(async (tx) => {
    const where = and(eq(planItem.planId, planId), eq(planItem.day, day), eq(planItem.slot, slot));
    const [current] = await tx.select().from(planItem).where(where);
    if (!current) throw new Error(`Plan ${planId} has no item at ${day}-${slot}`);
    let swap = {};
    if (change.recipe !== undefined) {
      const ids = await recipeIdsBySlug(tx, [change.recipe]);
      const recipeId = ids.get(change.recipe);
      if (!recipeId) throw new Error(`Unknown recipe "${change.recipe}"`);
      if (recipeId !== current.recipeId) swap = { recipeId, swappedFromRecipeId: current.recipeId };
    }
    await tx
      .update(planItem)
      .set({
        ...(change.locked === undefined ? {} : { locked: change.locked }),
        ...(change.status === undefined ? {} : { status: change.status }),
        ...(change.note === undefined ? {} : { note: change.note }),
        ...swap,
        lastChangedBy: changedBy,
      })
      .where(where);
  });
}

/** Stores a plan's score again after a change (a swapped meal changes the week's goals). */
export async function setPlanScore(db: Db, planId: string, score: ScoreResult) {
  await db
    .update(plan)
    .set({ score: score.total, scoreBreakdown: score.lines })
    .where(eq(plan.id, planId));
}
