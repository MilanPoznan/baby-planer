import { and, asc, eq, inArray, or } from "drizzle-orm";
import { buildCatalog } from "@/domain/derive";
import type { LocalDate } from "@/domain/dates";
import type { IngredientCategory, Unit } from "@/domain/enums";
import {
  buildShoppingList,
  mergeShoppingList,
  roundForDisplay,
  type ShoppingItem,
} from "@/domain/shopping";
import { loadIngredients, loadRecipesByIds } from "./catalog";
import type { Db } from "./client";
import { loadActivePlan, loadPlan } from "./plans";
import { ingredient, plan, shoppingItem } from "./schema";

/** Shopping list of a plan (BUSINESS_LOGIC §10): domain list ↔ `shopping_item` rows. */

export interface StoredShoppingItem extends ShoppingItem {
  id: string;
  /** Catalog name of a plan item ("Jogurt"); null for manual items (they have `label`). */
  name: string | null;
}

/** Plan lines use the domain key `${ingredient}|${unit}`; manual items get their own key. */
export async function loadShoppingList(db: Db, planId: string): Promise<StoredShoppingItem[]> {
  const rows = await db
    .select({ row: shoppingItem, slug: ingredient.slug, name: ingredient.nameSr })
    .from(shoppingItem)
    .leftJoin(ingredient, eq(ingredient.id, shoppingItem.ingredientId))
    .where(eq(shoppingItem.planId, planId))
    .orderBy(asc(shoppingItem.category), asc(ingredient.slug), asc(shoppingItem.id));
  return rows.map(({ row, slug, name }) => ({
    id: row.id,
    name,
    key: row.source === "plan" ? `${slug}|${row.unit}` : `manual|${row.id}`,
    ingredient: slug,
    label: row.label,
    category: row.category,
    amount: row.amount,
    unit: row.unit,
    checked: row.checked,
    source: row.source,
    noLongerNeeded: row.noLongerNeeded,
  }));
}

/**
 * (Re)builds the plan's shopping list from its current items: skipped slots
 * don't count, checked and manual items are kept, and lines that are no
 * longer needed are flagged instead of deleted (§10).
 */
export async function syncShoppingList(db: Db, planId: string): Promise<StoredShoppingItem[]> {
  return db.transaction(async (tx) => {
    const stored = await loadPlan(tx, planId);
    if (!stored) throw new Error(`Unknown plan ${planId}`);
    const records = await loadRecipesByIds(tx, [...new Set(stored.items.map((i) => i.recipeId))]);
    const fresh = buildShoppingList(
      stored.items.map((i) => ({ recipe: i.recipe, status: i.status })),
      new Map(records.map((r) => [r.recipe.slug, r.recipe])),
      buildCatalog(await loadIngredients(tx, stored.householdId)),
      stored.config.shoppingCategoryOrder,
    );
    const existing = await loadShoppingList(tx, planId);
    const byKey = new Map(existing.map((i) => [i.key, i]));
    const slugs = [...new Set(fresh.map((l) => l.ingredient))];
    const ingredientIds = new Map(
      slugs.length === 0
        ? []
        : (
            await tx
              .select({ id: ingredient.id, slug: ingredient.slug })
              .from(ingredient)
              .where(inArray(ingredient.slug, slugs))
          ).map((r) => [r.slug, r.id]),
    );

    const inserts: (typeof shoppingItem.$inferInsert)[] = [];
    for (const item of mergeShoppingList(existing, fresh)) {
      if (item.source === "manual") continue;
      const previous = byKey.get(item.key);
      if (!previous) {
        inserts.push({
          planId,
          householdId: stored.householdId,
          ingredientId: ingredientIds.get(item.ingredient!)!,
          amount: item.amount,
          unit: item.unit,
          category: item.category,
          source: "plan",
        });
      } else if (
        previous.amount !== item.amount ||
        previous.category !== item.category ||
        previous.noLongerNeeded !== item.noLongerNeeded
      ) {
        await tx
          .update(shoppingItem)
          .set({
            amount: item.amount,
            category: item.category,
            noLongerNeeded: item.noLongerNeeded,
          })
          .where(eq(shoppingItem.id, previous.id));
      }
    }
    // One statement for the new lines: a first list has ~40 of them, each a round trip otherwise.
    if (inserts.length > 0) await tx.insert(shoppingItem).values(inserts);
    return loadShoppingList(tx, planId);
  });
}

export async function setShoppingItemChecked(
  db: Db,
  id: string,
  checked: boolean,
  checkedBy: string | null = null,
) {
  await db
    .update(shoppingItem)
    .set({ checked, checkedBy: checked ? checkedBy : null, checkedAt: checked ? new Date() : null })
    .where(eq(shoppingItem.id, id));
}

export async function addManualShoppingItem(
  db: Db,
  planId: string,
  item: {
    label: string;
    category?: IngredientCategory;
    amount?: number | null;
    unit?: Unit | null;
  },
): Promise<string> {
  const [owner] = await db
    .select({ householdId: plan.householdId })
    .from(plan)
    .where(eq(plan.id, planId));
  if (!owner) throw new Error(`Unknown plan ${planId}`);
  const [row] = await db
    .insert(shoppingItem)
    .values({
      planId,
      householdId: owner.householdId,
      label: item.label,
      category: item.category ?? "other",
      amount: item.amount ?? null,
      unit: item.unit ?? null,
      source: "manual",
    })
    .returning({ id: shoppingItem.id });
  return row!.id;
}

/**
 * Removes a manual item, or a plan item that is no longer needed (§10: those are flagged first,
 * the parents remove them). Returns false when there was nothing to remove.
 */
export async function deleteShoppingItem(db: Db, id: string): Promise<boolean> {
  const deleted = await db
    .delete(shoppingItem)
    .where(
      and(
        eq(shoppingItem.id, id),
        or(eq(shoppingItem.source, "manual"), eq(shoppingItem.noLongerNeeded, true)),
      ),
    )
    .returning({ id: shoppingItem.id });
  return deleted.length > 0;
}

export interface ShoppingRow {
  id: string;
  /** Catalog name, or the text of a manual item. */
  name: string;
  category: IngredientCategory;
  /** Rounded up for display (§10); null for "to taste" and manual items without an amount. */
  displayAmount: number | null;
  unit: Unit | null;
  checked: boolean;
  source: "plan" | "manual";
  noLongerNeeded: boolean;
}

export interface WeekShoppingList {
  planId: string;
  /** Store order of the categories (from the plan's config). */
  categoryOrder: readonly IngredientCategory[];
  /** In store order, then by name; checked items keep their place (the list doesn't jump). */
  items: ShoppingRow[];
}

/** The shopping list of a baby's week as the shopping screen shows it; null without a plan. */
export async function loadWeekShoppingList(
  db: Db,
  babyId: string,
  weekStart: LocalDate,
): Promise<WeekShoppingList | null> {
  const active = await loadActivePlan(db, babyId, weekStart);
  if (!active) return null;
  const order = active.config.shoppingCategoryOrder;
  const items = (await loadShoppingList(db, active.id))
    .map((item): ShoppingRow => ({
      id: item.id,
      name: item.name ?? item.label ?? "",
      category: item.category,
      displayAmount:
        item.amount === null || item.unit === null ? null : roundForDisplay(item.amount, item.unit),
      unit: item.unit,
      checked: item.checked,
      source: item.source,
      noLongerNeeded: item.noLongerNeeded,
    }))
    .sort(
      (a, b) =>
        order.indexOf(a.category) - order.indexOf(b.category) ||
        a.name.localeCompare(b.name, "sr-Latn") ||
        (a.id < b.id ? -1 : 1),
    );
  return { planId: active.id, categoryOrder: order, items };
}
