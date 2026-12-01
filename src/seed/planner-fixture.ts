/** Shared setup for planner tests on the real seed. */
import type { PlannerInput } from "@/domain/context";
import { buildCatalog, deriveRecipeFacts } from "@/domain/derive";
import { ALLERGENS, type Allergen, type AllergenStatus } from "@/domain/enums";
import { generatePlan } from "@/domain/planner";
import { loadSeed } from "./load";

export const SEED = loadSeed();
export const CATALOG = buildCatalog(SEED.ingredients);
export const RECIPES = new Map(SEED.recipes.map((r) => [r.slug, r]));
export const FACTS = new Map(SEED.recipes.map((r) => [r.slug, deriveRecipeFacts(r, CATALOG)]));

/** BUSINESS_LOGIC §14 asks for at least 200 seeds; PROPERTY_SEEDS=20 speeds up local runs. */
export const PROPERTY_SEEDS = Number(process.env.PROPERTY_SEEDS ?? 200);
export const WEEK = "2026-12-07"; // a Monday

export const allIntroduced = (
  overrides: Partial<Record<Allergen, AllergenStatus>> = {},
): Record<Allergen, AllergenStatus> => ({
  ...(Object.fromEntries(ALLERGENS.map((a) => [a, "introduced_ok"])) as Record<
    Allergen,
    AllergenStatus
  >),
  ...overrides,
});

export function seedInput(overrides: Partial<PlannerInput> = {}): PlannerInput {
  return {
    recipes: SEED.recipes,
    catalog: CATALOG,
    stage: "12_18",
    ageMonths: 14,
    weekStart: WEEK,
    seed: 1,
    allergenStatus: allIntroduced(),
    ...overrides,
  };
}

/** Generates plans for seeds 1..n; throws if any seed fails. */
export function plansFor(input: PlannerInput, seeds = PROPERTY_SEEDS) {
  return Array.from({ length: seeds }, (_, i) => {
    const result = generatePlan({ ...input, seed: i + 1 });
    if (!result.ok) throw new Error(`seed ${i + 1}: ${result.error.code}`);
    return { seed: i + 1, ...result };
  });
}
