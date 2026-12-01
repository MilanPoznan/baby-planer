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

// The owner's test profile: 14 months, eats everything, peanut marked as an allergy for testing.
// Plus: tofu excluded by the parents, one lunch refused yesterday, one breakfast loved.
const REFUSED = "teleci-gulas-sa-krompirom";
const status = allIntroduced({ peanut: "avoid" });
const input = seedInput({
  allergenStatus: status,
  excludedIngredients: ["tofu"],
  feedback: [
    { recipe: REFUSED, rating: "refused", givenOn: addDays(WEEK, -1) },
    { recipe: "kajgana-sa-spanacem", rating: "loved", givenOn: addDays(WEEK, -1) },
  ],
});
let plans: ReturnType<typeof plansFor>;
beforeAll(() => {
  plans = plansFor(input);
}, 300_000);

describe(`planner on the real seed — test baby (peanut avoided), ${PROPERTY_SEEDS} seeds`, () => {
  it("never breaks a hard rule", () => {
    const profile = { stage: "12_18" as const, ageMonths: 14, status, excluded: ["tofu"] };
    const problems = plans.flatMap((p) =>
      hardRuleViolations(p.items, RECIPES, CATALOG, profile).map((x) => `seed ${p.seed}: ${x}`),
    );
    expect(problems).toEqual([]);
  });

  it("never offers peanut", () => {
    const withPeanut = plans.flatMap((p) =>
      p.items.filter((i) => FACTS.get(i.recipe)?.allergens.includes("peanut")),
    );
    expect(withPeanut).toEqual([]);
  });

  it("never offers an excluded ingredient", () => {
    const withTofu = plans.flatMap((p) =>
      p.items.filter((i) =>
        RECIPES.get(i.recipe)?.ingredients.some((x) => x.ingredient === "tofu"),
      ),
    );
    expect(withTofu).toEqual([]);
  });

  it("does not offer a recipe refused yesterday (14-day pause)", () => {
    expect(
      plans.filter((p) => p.items.some((i) => i.recipe === REFUSED)).map((p) => p.seed),
    ).toEqual([]);
  });
});
