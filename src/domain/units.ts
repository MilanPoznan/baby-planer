import type { Unit } from "./enums";
import type { Ingredient } from "./schemas";

/** Universal kitchen volume measures, in ml (not ingredient-specific). */
const VOLUME_IN_ML: Partial<Record<Unit, number>> = { ml: 1, tsp: 5, tbsp: 15 };

type ConvertibleIngredient = Pick<Ingredient, "defaultUnit" | "unitFactors">;

/**
 * Converts an amount to the ingredient's default unit (BUSINESS_LOGIC §10).
 * Returns null when no conversion is known: such amounts are listed separately,
 * never guessed. `pinch` is never summed (it means "a little, to taste").
 */
export function toDefaultUnit(
  amount: number,
  unit: Unit,
  ingredient: ConvertibleIngredient,
): number | null {
  const target = ingredient.defaultUnit;
  if (unit === "pinch") return null;
  if (unit === target) return amount;

  const fromMl = VOLUME_IN_ML[unit];
  const toMl = VOLUME_IN_ML[target];
  if (fromMl !== undefined && toMl !== undefined) return (amount * fromMl) / toMl;

  const factor = ingredient.unitFactors[unit];
  return factor === undefined ? null : amount * factor;
}

/** True when the unit can be used for the ingredient without breaking the shopping list sum. */
export function isUsableUnit(unit: Unit, ingredient: ConvertibleIngredient): boolean {
  return unit === "pinch" || toDefaultUnit(1, unit, ingredient) !== null;
}
