import { beforeAll, describe, expect, it } from "vitest";
import { addDays } from "@/domain/dates";
import { hardRuleViolations } from "./plan-checks";
import {
  CATALOG,
  FACTS,
  PROPERTY_SEEDS,
  RECIPES,
  WEEK,
  allIntroduced,
  plansFor,
  seedInput,
} from "./planner-fixture";

// Allergen introduction (BUSINESS_LOGIC §7): egg, fish and sesame not introduced yet,
// and the last new allergen was introduced the day before the plan starts.
const status = allIntroduced({ egg: "unknown", fish: "unknown", sesame: "unknown" });
const input = seedInput({ allergenStatus: status, lastAllergenIntroducedOn: addDays(WEEK, -1) });
let plans: ReturnType<typeof plansFor>;
beforeAll(() => {
  plans = plansFor(input);
}, 300_000);

const NEW = ["egg", "fish", "sesame"] as const;
const newIn = (recipe: string) =>
  (FACTS.get(recipe)?.allergens ?? []).filter((a) => NEW.some((n) => n === a));

describe(`planner on the real seed — introducing egg, fish, sesame, ${PROPERTY_SEEDS} seeds`, () => {
  it("never breaks a hard rule (including the introduction rules)", () => {
    const profile = { stage: "12_18" as const, ageMonths: 14, status, lastIntroductionOffset: 1 };
    const problems = plans.flatMap((p) =>
      hardRuleViolations(p.items, RECIPES, CATALOG, profile).map((x) => `seed ${p.seed}: ${x}`),
    );
    expect(problems).toEqual([]);
  });

  it("never offers a new allergen at dinner or the afternoon snack", () => {
    const evening = plans.flatMap((p) =>
      p.items.filter(
        (i) => (i.slot === "dinner" || i.slot === "snack_pm") && newIn(i.recipe).length > 0,
      ),
    );
    expect(evening).toEqual([]);
  });

  it("introduces at most one new allergen per recipe and per 3-day window", () => {
    for (const p of plans) {
      expect(p.items.every((i) => newIn(i.recipe).length <= 1)).toBe(true);
      const firsts = NEW.map((a) =>
        Math.min(...p.items.filter((i) => newIn(i.recipe).includes(a)).map((i) => i.day)),
      )
        .filter(Number.isFinite)
        .sort((a, b) => a - b);
      firsts.forEach(
        (day, k) => k > 0 && expect(day - (firsts[k - 1] as number)).toBeGreaterThanOrEqual(3),
      );
      if (firsts.length > 0) expect(firsts[0]).toBeGreaterThanOrEqual(2); // 3 days after the last one
    }
  });

  it("does introduce new allergens (the rules are not so strict that nothing new is ever offered)", () => {
    const introducing = plans.filter((p) => p.items.some((i) => newIn(i.recipe).length > 0));
    expect(introducing.length).toBeGreaterThan(plans.length / 2);
  });
});
