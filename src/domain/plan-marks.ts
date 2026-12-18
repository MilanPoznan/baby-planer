import { BLOCKING_STATUSES } from "./context";
import { ALLERGENS, type Allergen, type AllergenStatus } from "./enums";

/** A meal of a saved plan with the allergens derived from its recipe. */
export interface MealAllergens {
  day: number;
  allergens: readonly Allergen[];
}

export interface MealMarks {
  /** Allergens the baby has not eaten yet (status `unknown`): offered for the first time (§7). */
  newAllergens: Allergen[];
  /**
   * Allergens marked `avoid` or `reaction` after the plan was made. The planner never places
   * them (§3), so the meal must be flagged until it is changed.
   */
  blockedAllergens: Allergen[];
}

export interface PlanMarks {
  /** Same order as the input meals. */
  meals: MealMarks[];
  /** Each new allergen and the first day it is offered (§13: advice on that day). */
  firstOffered: { allergen: Allergen; day: number }[];
}

/**
 * Allergen marks of a saved plan under the baby's current statuses (missing = `unknown`).
 * Meals come in plan order (day, then slot), so the first meal with an allergen is its first offer.
 */
export function markPlanAllergens(
  meals: readonly MealAllergens[],
  status: Partial<Record<Allergen, AllergenStatus>>,
): PlanMarks {
  const statusOf = (allergen: Allergen) => status[allergen] ?? "unknown";
  const firstDay = new Map<Allergen, number>();
  const marks = meals.map(({ day, allergens }) => {
    const newAllergens = allergens.filter((a) => statusOf(a) === "unknown");
    for (const allergen of newAllergens) {
      const known = firstDay.get(allergen);
      if (known === undefined || day < known) firstDay.set(allergen, day);
    }
    return {
      newAllergens,
      blockedAllergens: allergens.filter((a) => BLOCKING_STATUSES.includes(statusOf(a))),
    };
  });
  return {
    meals: marks,
    firstOffered: [...firstDay]
      .map(([allergen, day]) => ({ allergen, day }))
      .sort(
        (a, b) => a.day - b.day || ALLERGENS.indexOf(a.allergen) - ALLERGENS.indexOf(b.allergen),
      ),
  };
}
