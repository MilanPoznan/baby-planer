import { beforeAll, describe, expect, it } from "vitest";
import { generatePlan } from "@/domain/planner";
import { hardRuleViolations } from "./plan-checks";
import {
  CATALOG,
  FACTS,
  PROPERTY_SEEDS,
  RECIPES,
  allIntroduced,
  plansFor,
  seedInput,
} from "./planner-fixture";

// Default profile: 14 months, every allergen introduced, no exclusions (BUSINESS_LOGIC §14).
const input = seedInput();
let plans: ReturnType<typeof plansFor>;
beforeAll(() => {
  plans = plansFor(input);
}, 300_000);

describe(`planner on the real seed — default profile, ${PROPERTY_SEEDS} seeds`, () => {
  it("never breaks a hard rule", () => {
    const profile = { stage: "12_18" as const, ageMonths: 14, status: allIntroduced() };
    const problems = plans.flatMap((p) =>
      hardRuleViolations(p.items, RECIPES, CATALOG, profile).map((x) => `seed ${p.seed}: ${x}`),
    );
    expect(problems).toEqual([]);
  });

  it("soft goal on the default profile: an iron-rich meal every day", () => {
    const missing = plans.filter((p) =>
      [0, 1, 2, 3, 4, 5, 6].some(
        (day) => !p.items.some((i) => i.day === day && FACTS.get(i.recipe)?.ironRich),
      ),
    );
    expect(missing.map((p) => p.seed)).toEqual([]);
  });

  it("soft goal on the default profile: exactly 2 fish meals a week", () => {
    const fishCounts = plans.map(
      (p) =>
        p.items.filter((i) => !i.slot.startsWith("snack") && RECIPES.get(i.recipe)?.main === "fish")
          .length,
    );
    expect(fishCounts.filter((n) => n !== 2)).toEqual([]);
  });

  it("is deterministic: the same seed reproduces the same plan", () => {
    const again = generatePlan({ ...input, seed: 7 });
    expect(again.ok && again.items).toEqual(plans[6]?.items);
  });
});
