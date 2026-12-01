import { asc, eq, inArray } from "drizzle-orm";
import { buildCatalog } from "@/domain/derive";
import type { IngredientCategory, Unit } from "@/domain/enums";
import { buildShoppingList, mergeShoppingList, type ShoppingItem } from "@/domain/shopping";
import { loadIngredients, loadRecipesByIds } from "./catalog";
import type { Db } from "./client";
import { loadPlan } from "./plans";
import { ingredient, plan, shoppingItem } from "./schema";

/** Shopping list of a plan (BUSINESS_LOGIC §10): domain list ↔ `shopping_item` rows. */

export interface StoredShoppingItem extends ShoppingItem {
  id: string;
}

/** Plan lines use the domain key `${ingredient}|${unit}`; manual items get their own key. */
export async function loadShoppingList(db: Db, planId: string): Promise<StoredShoppingItem[]> {
  const rows = await db
    .select({ row: shoppingItem, slug: ingredient.slug })
    .from(shoppingItem)
    .leftJoin(ingredient, eq(ingredient.id, shoppingItem.ingredientId))
    .where(eq(shoppingItem.planId, planId))
    .orderBy(asc(shoppingItem.category), asc(ingredient.slug), asc(shoppingItem.id));
  return rows.map(({ row, slug }) => ({
    id: row.id,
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

    for (const item of mergeShoppingList(existing, fresh)) {
      if (item.source === "manual") continue;
      const previous = byKey.get(item.key);
      if (!previous) {
        await tx.insert(shoppingItem).values({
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
