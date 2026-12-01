/**
 * Test helper: an INDEPENDENT re-implementation of the hard rules (BUSINESS_LOGIC
 * §3, §7), written without reusing the planner's rule code, so property tests
 * actually check the planner instead of agreeing with it.
 */
import type { PlanItem } from "@/domain/context";
import { deriveRecipeFacts, type Catalog } from "@/domain/derive";
import {
  SLOTS,
  type Allergen,
  type AllergenStatus,
  type Slot,
  type StageKey,
} from "@/domain/enums";
import type { Recipe } from "@/domain/schemas";

export interface CheckProfile {
  stage: StageKey;
  ageMonths: number;
  status: Partial<Record<Allergen, AllergenStatus>>;
  excluded?: readonly string[];
  /** Days from the last logged introduction to the plan's Monday. */
  lastIntroductionOffset?: number;
}

const SNACK_SLOTS: readonly Slot[] = ["snack_am", "snack_pm"];
const NEW_ALLERGEN_SLOTS: readonly Slot[] = ["breakfast", "snack_am", "lunch"];
const MEAL_TYPE_OF: Record<Slot, string> = {
  breakfast: "breakfast",
  snack_am: "snack",
  lunch: "lunch",
  snack_pm: "snack",
  dinner: "dinner",
};

export function hardRuleViolations(
  items: readonly PlanItem[],
  recipes: ReadonlyMap<string, Recipe>,
  catalog: Catalog,
  profile: CheckProfile,
): string[] {
  const problems: string[] = [];
  const statusOf = (a: Allergen) => profile.status[a] ?? "unknown";
  const recipeAt = (day: number, slot: Slot) => {
    const item = items.find((i) => i.day === day && i.slot === slot);
    return item ? recipes.get(item.recipe) : undefined;
  };

  // Structure: every day has each slot exactly once.
  if (items.length !== 35) problems.push(`expected 35 items, got ${items.length}`);
  for (let day = 0; day < 7; day++) {
    const slots = items.filter((i) => i.day === day).map((i) => i.slot);
    if (SLOTS.some((s) => slots.filter((x) => x === s).length !== 1)) {
      problems.push(`day ${day} slots ${slots}`);
    }
  }

  const firstNewDay = new Map<Allergen, number>();
  for (const item of items) {
    const where = `${item.day}-${item.slot} ${item.recipe}`;
    const recipe = recipes.get(item.recipe);
    if (!recipe) {
      problems.push(`${where}: unknown recipe`);
      continue;
    }
    const facts = deriveRecipeFacts(recipe, catalog);
    const ingredients = recipe.ingredients.map((i) => catalog.get(i.ingredient)!);
    const isSnack = SNACK_SLOTS.includes(item.slot);

    if (!recipe.stages.some((s) => s.stage === profile.stage)) problems.push(`${where}: stage`);
    if (!recipe.mealTypes.some((m) => m === MEAL_TYPE_OF[item.slot])) {
      problems.push(`${where}: meal type`);
    }
    for (const a of facts.allergens) {
      if (statusOf(a) === "avoid" || statusOf(a) === "reaction")
        problems.push(`${where}: avoided ${a}`);
    }
    for (const i of ingredients) {
      if (profile.excluded?.includes(i.slug)) problems.push(`${where}: excluded ${i.slug}`);
      if (i.blocked) problems.push(`${where}: blocked ${i.slug}`);
      if (i.minAgeMonths > profile.ageMonths) problems.push(`${where}: too young for ${i.slug}`);
    }
    if (item.day < 5 && recipe.prepMinutes > (isSnack ? 15 : 40)) {
      problems.push(`${where}: prep ${recipe.prepMinutes}`);
    }

    const newOnes = facts.allergens.filter((a) => statusOf(a) === "unknown");
    if (newOnes.length > 1) problems.push(`${where}: ${newOnes.length} new allergens at once`);
    if (newOnes.length > 0 && !NEW_ALLERGEN_SLOTS.includes(item.slot)) {
      problems.push(`${where}: new allergen ${newOnes} in ${item.slot}`);
    }
    for (const a of newOnes) firstNewDay.set(a, Math.min(firstNewDay.get(a) ?? 7, item.day));
  }

  // Repetition: meals once a week, snacks at most twice, never twice the same day.
  const usesOf = new Map<string, PlanItem[]>();
  for (const item of items) usesOf.set(item.recipe, [...(usesOf.get(item.recipe) ?? []), item]);
  for (const [recipe, uses] of usesOf) {
    const allSnacks = uses.every((u) => SNACK_SLOTS.includes(u.slot));
    if (uses.length > (allSnacks ? 2 : 1)) problems.push(`${recipe}: used ${uses.length}×`);
    if (new Set(uses.map((u) => u.day)).size !== uses.length)
      problems.push(`${recipe}: twice on one day`);
  }

  // Same main on consecutive days (meals only); lunch vs dinner the same day.
  for (let day = 0; day < 7; day++) {
    for (const slot of ["breakfast", "lunch", "dinner"] as const) {
      const today = recipeAt(day, slot);
      const yesterday = day > 0 ? recipeAt(day - 1, slot) : undefined;
      if (today && yesterday && today.main === yesterday.main) {
        problems.push(`${day}-${slot}: same main as the day before`);
      }
    }
    if (recipeAt(day, "lunch")?.main === recipeAt(day, "dinner")?.main) {
      problems.push(`day ${day}: lunch and dinner share a main`);
    }
  }

  // Weekly ingredient limits (e.g. canned tuna).
  for (const ingredient of catalog.values()) {
    if (ingredient.limitPerWeek === null) continue;
    const n = items.filter((i) =>
      recipes.get(i.recipe)?.ingredients.some((x) => x.ingredient === ingredient.slug),
    ).length;
    if (n > ingredient.limitPerWeek)
      problems.push(`${ingredient.slug}: ${n}× over the weekly limit`);
  }

  // New allergens: first appearances >= 3 days apart, and >= 3 days after the last logged one.
  const firsts = [...firstNewDay.values()].sort((a, b) => a - b);
  for (let i = 1; i < firsts.length; i++) {
    if ((firsts[i] as number) - (firsts[i - 1] as number) < 3) {
      problems.push(`new allergens too close together: days ${firsts}`);
    }
  }
  const offset = profile.lastIntroductionOffset;
  if (offset !== undefined && firsts.length > 0 && (firsts[0] as number) + offset < 3) {
    problems.push("first new allergen too soon after the last logged introduction");
  }
  return problems;
}
