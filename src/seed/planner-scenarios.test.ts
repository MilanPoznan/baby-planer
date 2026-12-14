import { describe, expect, it } from "vitest";
import { DEFAULT_PLANNER_CONFIG } from "@/domain/config";
import { addDays } from "@/domain/dates";
import { generatePlan, swapSlot } from "@/domain/planner";
import { buildShoppingList } from "@/domain/shopping";
import { toDefaultUnit } from "@/domain/units";
import { hardRuleViolations } from "./plan-checks";
import {
  CATALOG,
  FACTS,
  RECIPES,
  WEEK,
  allIntroduced,
  plansFor,
  seedInput,
} from "./planner-fixture";

// Scenario tests on the real seed (BUSINESS_LOGIC §14): fewer seeds, specific situations.
const SCENARIO_SEEDS = 30;

describe("planner scenarios on the real seed", () => {
  it("returns NOT_ENOUGH_RECIPES (with the reason) instead of relaxing a rule: no milk, gluten and egg", () => {
    const result = generatePlan(
      seedInput({
        allergenStatus: allIntroduced({ milk: "avoid", gluten: "avoid", egg: "avoid" }),
      }),
    );
    expect(result.ok).toBe(false);
    if (result.ok || result.error.code !== "NOT_ENOUGH_RECIPES") return;
    const breakfast = result.error.slots.find((s) => s.slot === "breakfast");
    expect(breakfast?.considered).toBe(21);
    expect(breakfast?.excludedBy.allergen).toBe(20); // only the quinoa porridge is left
  });

  it("a reaction excludes the allergen completely (and drops the fish goal)", () => {
    const plans = plansFor(
      seedInput({ allergenStatus: allIntroduced({ fish: "reaction" }) }),
      SCENARIO_SEEDS,
    );
    expect(
      plans.flatMap((p) => p.items.filter((i) => FACTS.get(i.recipe)?.allergens.includes("fish"))),
    ).toEqual([]);
    expect(plans.every((p) => p.score.lines.find((l) => l.rule === "fish_target")?.met)).toBe(true);
  }, 120_000);

  it("a milk allergy is covered: 7 milk-free breakfasts (with the quinoa porridge), one per day", () => {
    const plans = plansFor(
      seedInput({ allergenStatus: allIntroduced({ milk: "avoid" }) }),
      SCENARIO_SEEDS,
    );
    for (const plan of plans) {
      expect(plan.items.filter((i) => FACTS.get(i.recipe)?.allergens.includes("milk"))).toEqual([]);
      const breakfasts = plan.items.filter((i) => i.slot === "breakfast").map((i) => i.recipe);
      expect(new Set(breakfasts).size).toBe(7);
    }
  }, 120_000);

  it("paused introduction ⇒ no recipe with a not-yet-introduced allergen", () => {
    const input = seedInput({
      allergenStatus: allIntroduced({ egg: "unknown" }),
      allergenIntroductionPaused: true,
    });
    const plans = plansFor(input, SCENARIO_SEEDS);
    expect(
      plans.flatMap((p) => p.items.filter((i) => FACTS.get(i.recipe)?.allergens.includes("egg"))),
    ).toEqual([]);
  }, 120_000);

  it("swapping a meal keeps the plan valid and changes only that meal", () => {
    const input = seedInput({ allergenStatus: allIntroduced({ peanut: "avoid" }) });
    const profile = {
      stage: "12_18" as const,
      ageMonths: 14,
      status: allIntroduced({ peanut: "avoid" }),
    };
    let swapped = 0;
    for (const plan of plansFor(input, 10)) {
      const day = plan.seed % 7;
      const swap = swapSlot(input, plan.items, day, "lunch", plan.seed);
      if (!swap.ok) {
        // A tightly packed slot (seed 9: Wednesday lunch) is explained, never relaxed.
        const { considered, excludedBy } = swap.error.diagnosis;
        expect(Object.values(excludedBy).reduce((a, b) => a + b, 0)).toBe(considered);
        continue;
      }
      swapped++;
      expect(swap.next).not.toBe(swap.previous);
      expect(hardRuleViolations(swap.items, RECIPES, CATALOG, profile)).toEqual([]);
      expect(swap.items.filter((item, k) => item !== plan.items[k])).toHaveLength(1);
    }
    expect(swapped).toBeGreaterThanOrEqual(8);
  }, 120_000);

  it("a loved recipe appears more often (statistical, 500 seeds, lighter search)", () => {
    const config = {
      ...DEFAULT_PLANNER_CONFIG,
      attempts: 6,
      improveTopPlans: 1,
      improvementPasses: 1,
    };
    const LOVED = "oslic-sa-pire-krompirom-i-graskom"; // in ~30% of plans without feedback
    const count = (feedback: Parameters<typeof seedInput>[0]) =>
      plansFor(seedInput({ config, ...feedback }), 500).filter((p) =>
        p.items.some((i) => i.recipe === LOVED),
      ).length;
    const baseline = count({});
    const loved = count({
      feedback: [{ recipe: LOVED, rating: "loved", givenOn: addDays(WEEK, -1) }],
    });
    expect(loved).toBeGreaterThan(baseline * 1.2);
  }, 300_000);

  it("the shopping list sums each catalog ingredient once per unit, matching the plan", () => {
    const [plan] = plansFor(seedInput(), 1);
    const lines = buildShoppingList(plan!.items, RECIPES, CATALOG);
    expect(new Set(lines.map((l) => l.key)).size).toBe(lines.length);
    const oats = plan!.items
      .flatMap((i) => RECIPES.get(i.recipe)!.ingredients)
      .filter((x) => x.ingredient === "ovsene-pahuljice")
      .reduce((sum, x) => sum + toDefaultUnit(x.amount, x.unit, CATALOG.get(x.ingredient)!)!, 0);
    expect(lines.find((l) => l.key === "ovsene-pahuljice|g")?.amount ?? 0).toBeCloseTo(oats);
  });
});
