import { DEFAULT_PLANNER_CONFIG } from "./config";
import type { Catalog } from "./derive";
import type { IngredientCategory, ItemStatus, Unit } from "./enums";
import type { Recipe } from "./schemas";
import { toDefaultUnit } from "./units";

/** One line of the generated shopping list (BUSINESS_LOGIC §10). */
export interface ShoppingLine {
  /** Identity for regeneration: `${ingredient}|${unit}`. */
  key: string;
  ingredient: string;
  category: IngredientCategory;
  /** Exact sum; null for "a pinch" items (not summed). */
  amount: number | null;
  /** Rounded up for display; null when `amount` is null. */
  displayAmount: number | null;
  unit: Unit;
}

export interface ShoppingSource {
  recipe: string;
  status?: ItemStatus;
}

/** Display rounding: pieces/spoons ↑ 0.5, slices ↑ 1, grams ↑ 5, ml ↑ 10. */
const ROUND_STEP: Record<Unit, number> = {
  pcs: 0.5,
  tbsp: 0.5,
  tsp: 0.5,
  slice: 1,
  g: 5,
  ml: 10,
  pinch: 1,
};

export function roundForDisplay(amount: number, unit: Unit): number {
  const step = ROUND_STEP[unit];
  // The epsilon keeps float noise (0.1 + 0.2) from rounding up a whole step.
  return Math.ceil(amount / step - 1e-9) * step;
}

/**
 * Sums ingredients of all non-skipped slots by catalog ingredient (never by
 * text), in the ingredient's default unit when the conversion is known.
 * Each slot is one cooking of the recipe as written (base servings).
 */
export function buildShoppingList(
  sources: readonly ShoppingSource[],
  recipes: ReadonlyMap<string, Recipe>,
  catalog: Catalog,
  categoryOrder: readonly IngredientCategory[] = DEFAULT_PLANNER_CONFIG.shoppingCategoryOrder,
): ShoppingLine[] {
  const lines = new Map<string, ShoppingLine>();
  for (const source of sources) {
    if (source.status === "skipped") continue;
    const recipe = recipes.get(source.recipe);
    if (!recipe) throw new Error(`Unknown recipe "${source.recipe}" in shopping list`);
    for (const item of recipe.ingredients) {
      const ingredient = catalog.get(item.ingredient);
      if (!ingredient) throw new Error(`Unknown ingredient "${item.ingredient}" in shopping list`);
      const converted = toDefaultUnit(item.amount, item.unit, ingredient);
      const unit = converted === null ? item.unit : ingredient.defaultUnit;
      const add = item.unit === "pinch" ? null : (converted ?? item.amount);
      const key = `${ingredient.slug}|${unit}`;
      const line = lines.get(key);
      if (line) {
        line.amount = line.amount === null || add === null ? null : line.amount + add;
      } else {
        lines.set(key, {
          key,
          ingredient: ingredient.slug,
          category: ingredient.category,
          amount: add,
          displayAmount: null,
          unit,
        });
      }
    }
  }

  const name = (slug: string) => catalog.get(slug)!.nameSr; // every line comes from the catalog
  return [...lines.values()]
    .map((line) => ({
      ...line,
      displayAmount: line.amount === null ? null : roundForDisplay(line.amount, line.unit),
    }))
    .sort(
      (a, b) =>
        categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category) ||
        name(a.ingredient).localeCompare(name(b.ingredient), "sr-Latn") ||
        a.unit.localeCompare(b.unit),
    );
}

/** A persisted shopping list entry (plan-generated or added by hand). */
export interface ShoppingItem {
  key: string;
  ingredient: string | null;
  label: string | null;
  category: IngredientCategory;
  amount: number | null;
  unit: Unit | null;
  checked: boolean;
  source: "plan" | "manual";
  noLongerNeeded: boolean;
}

/**
 * Regenerates the list after a plan change (§10): keeps `checked` and manual
 * items; plan items that are no longer needed are flagged, not deleted.
 */
export function mergeShoppingList(
  existing: readonly ShoppingItem[],
  fresh: readonly ShoppingLine[],
): ShoppingItem[] {
  const previous = new Map(existing.filter((i) => i.source === "plan").map((i) => [i.key, i]));
  const freshKeys = new Set(fresh.map((l) => l.key));

  const current = fresh.map((line): ShoppingItem => ({
    key: line.key,
    ingredient: line.ingredient,
    label: null,
    category: line.category,
    amount: line.amount,
    unit: line.unit,
    checked: previous.get(line.key)?.checked ?? false,
    source: "plan",
    noLongerNeeded: false,
  }));
  const gone = existing
    .filter((i) => i.source === "plan" && !freshKeys.has(i.key))
    .map((i) => ({ ...i, noLongerNeeded: true }));
  const manual = existing.filter((i) => i.source === "manual");
  return [...current, ...gone, ...manual];
}
