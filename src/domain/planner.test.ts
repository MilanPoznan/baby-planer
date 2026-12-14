import { describe, expect, it } from "vitest";
import {
  ALL_INTRODUCED,
  LIGHT_CONFIG,
  PLANNER_RECIPES,
  SPARE_MEALS,
  plannerInput,
} from "./__fixtures__/planner";
import { prepareContext, type PlanItem, type PlannerInput } from "./context";
import { SLOTS } from "./enums";
import { explainPlan, generatePlan, regenerateUnlocked, swapSlot } from "./planner";
import { PlanState, violation } from "./rules";

function plan(overrides: Partial<PlannerInput> = {}) {
  const result = generatePlan(plannerInput(overrides));
  if (!result.ok) throw new Error(`expected a plan, got ${result.error.code}`);
  return result;
}

/** Every item must be allowed given all the other items. */
function hardRuleViolations(input: PlannerInput, items: readonly PlanItem[]) {
  const ctx = prepareContext(input);
  return items.flatMap((item) => {
    const rest = new PlanState();
    for (const other of items)
      if (other !== item) rest.place(other.day, other.slot, ctx.bySlug.get(other.recipe)!);
    const rule = violation(ctx.bySlug.get(item.recipe)!, item.day, item.slot, rest, ctx);
    return rule && !item.locked ? [`${item.day}-${item.slot} ${item.recipe}: ${rule}`] : [];
  });
}

const withoutRecipes = (...slugs: string[]) =>
  PLANNER_RECIPES.filter((r) => !slugs.includes(r.slug));

describe("generatePlan", () => {
  it("fills all 35 slots without breaking a hard rule", () => {
    const result = plan();
    expect(result.items).toHaveLength(35);
    for (let day = 0; day < 7; day++) {
      expect(result.items.filter((i) => i.day === day).map((i) => i.slot)).toEqual(SLOTS);
    }
    expect(hardRuleViolations(plannerInput(), result.items)).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it("is deterministic: same input and seed ⇒ same plan; another seed ⇒ another plan", () => {
    expect(plan().items).toEqual(plan().items);
    expect(plan({ seed: 2 }).items).not.toEqual(plan().items);
  });

  it("depends on the set of recipes, not on their order (e.g. rows from a database)", () => {
    const reversed = [...plannerInput().recipes].reverse();
    expect(plan({ recipes: reversed })).toEqual(plan());
  });

  it("local improvement never lowers the score", () => {
    const noImprovement = plan({ config: { ...LIGHT_CONFIG, improvementPasses: 0 } });
    expect(plan().score.total).toBeGreaterThanOrEqual(noImprovement.score.total);
  });

  it("rejects a week that does not start on Monday", () => {
    expect(generatePlan(plannerInput({ weekStart: "2026-12-08" }))).toMatchObject({
      ok: false,
      error: { code: "INVALID_WEEK_START", weekStart: "2026-12-08" },
    });
  });

  it("does not plan a stage without defined slots", () => {
    expect(generatePlan(plannerInput({ stage: "under_12" }))).toMatchObject({
      ok: false,
      error: { code: "STAGE_NOT_SUPPORTED", stage: "under_12" },
    });
  });

  it("explains slots that no recipe can fill, instead of relaxing a rule", () => {
    const result = generatePlan(
      plannerInput({
        recipes: withoutRecipes("breakfast-4", "breakfast-8"), // only breakfasts with egg, milk or gluten
        allergenStatus: { ...ALL_INTRODUCED, egg: "avoid", milk: "avoid", gluten: "avoid" },
      }),
    );
    expect(result.ok).toBe(false);
    if (result.ok || result.error.code !== "NOT_ENOUGH_RECIPES")
      throw new Error("expected NOT_ENOUGH_RECIPES");
    expect(result.error.slots).toHaveLength(7);
    expect(result.error.slots[0]).toEqual({
      day: 0,
      slot: "breakfast",
      considered: 6,
      excludedBy: { allergen: 6 },
    });
  });

  it("reports the slot where attempts keep failing (6 lunches for 7 days)", () => {
    const result = generatePlan(plannerInput({ recipes: withoutRecipes("lunch-7", "lunch-8") }));
    if (result.ok || result.error.code !== "NOT_ENOUGH_RECIPES")
      throw new Error("expected NOT_ENOUGH_RECIPES");
    const worst = result.error.slots[0]!;
    expect(worst.slot).toBe("lunch");
    expect(worst.excludedBy.repeat).toBeGreaterThan(0);
  });

  it("lists the most frequent failing slots when different fill orders fail in different places", () => {
    const shortOfEverything = withoutRecipes(
      "lunch-7",
      "lunch-8",
      ...[4, 5, 6, 7, 8].map((n) => `snack-${n}`),
    );
    const result = generatePlan(plannerInput({ recipes: shortOfEverything }));
    if (result.ok || result.error.code !== "NOT_ENOUGH_RECIPES")
      throw new Error("expected NOT_ENOUGH_RECIPES");
    const slots = result.error.slots.map((s) => s.slot);
    expect(slots).toContain("lunch"); // lunch-first order runs out of lunches
    expect(slots.some((s) => s.startsWith("snack"))).toBe(true); // day-by-day order runs out of snacks first
  });

  it("keeps locked slots and marks them", () => {
    const result = plan({ locked: [{ day: 2, slot: "lunch", recipe: "lunch-5" }] });
    expect(result.items.find((i) => i.day === 2 && i.slot === "lunch")).toEqual({
      day: 2,
      slot: "lunch",
      recipe: "lunch-5",
      locked: true,
    });
    expect(result.items.filter((i) => i.locked)).toHaveLength(1);
  });

  it("replaces a locked recipe that became unsafe and warns", () => {
    const result = plan({
      recipes: [...PLANNER_RECIPES, ...SPARE_MEALS],
      allergenStatus: { ...ALL_INTRODUCED, fish: "avoid" },
      locked: [{ day: 1, slot: "lunch", recipe: "lunch-4" }],
    });
    expect(result.warnings).toEqual([
      {
        code: "LOCKED_UNSAFE_REPLACED",
        day: 1,
        slot: "lunch",
        recipe: "lunch-4",
        rule: "allergen",
      },
    ]);
    expect(result.items.find((i) => i.day === 1 && i.slot === "lunch")).toMatchObject({
      locked: false,
    });
    expect(result.items.some((i) => i.recipe === "lunch-4")).toBe(false);
  });

  it("replaces a locked dinner that would introduce a new allergen in the evening", () => {
    const result = plan({
      recipes: [...PLANNER_RECIPES, ...SPARE_MEALS],
      allergenStatus: { ...ALL_INTRODUCED, egg: "unknown" },
      locked: [{ day: 3, slot: "dinner", recipe: "dinner-1" }],
    });
    expect(result.warnings).toMatchObject([{ rule: "new_allergen_slot", recipe: "dinner-1" }]);
  });

  it("throws on a locked recipe that does not exist (caller error)", () => {
    expect(() =>
      generatePlan(plannerInput({ locked: [{ day: 0, slot: "lunch", recipe: "nope" }] })),
    ).toThrow(/Unknown recipe "nope"/);
  });
});

describe("regenerateUnlocked", () => {
  it("keeps locked items and regenerates the rest with a new seed", () => {
    const first = plan();
    const items = first.items.map((i) => (i.day === 0 ? { ...i, locked: true } : i));
    const again = regenerateUnlocked(plannerInput(), items, 99);
    if (!again.ok) throw new Error("expected a plan");
    expect(again.items.filter((i) => i.day === 0)).toEqual(items.filter((i) => i.day === 0));
    expect(again.items).not.toEqual(items);
  });
});

describe("swapSlot", () => {
  it("replaces one slot with a different recipe that breaks no rule", () => {
    const { items } = plan();
    const swap = swapSlot(plannerInput(), items, 0, "breakfast", 5);
    if (!swap.ok) throw new Error("expected a swap");
    const original = items.find((i) => i.day === 0 && i.slot === "breakfast")!;
    expect(swap.previous).toBe(original.recipe);
    expect(swap.next).not.toBe(original.recipe);
    expect(swap.items.filter((i, idx) => i !== items[idx])).toHaveLength(1);
    expect(hardRuleViolations(plannerInput(), swap.items)).toEqual([]);
    expect(swapSlot(plannerInput(), items, 0, "breakfast", 5)).toEqual(swap); // deterministic
  });

  it("prefers alternatives that keep all met goals", () => {
    const { items } = plan();
    const swap = swapSlot(plannerInput(), items, 0, "snack_am", 1);
    expect(swap).toMatchObject({ ok: true, worsened: [] });
  });

  it("when every alternative hurts a goal, picks the least damaging one and says which goal suffers", () => {
    // Spare lunches leave room for an alternative; none of them is fish, and both fish lunches are used.
    const input = plannerInput({ recipes: [...PLANNER_RECIPES, ...SPARE_MEALS] });
    const result = plan(input);
    expect(result.score.lines.find((l) => l.rule === "fish_target")?.met).toBe(true);
    const fish = result.items.find((i) => i.recipe === "lunch-4")!;
    const swap = swapSlot(input, result.items, fish.day, fish.slot, 1);
    if (!swap.ok) throw new Error("expected a swap");
    expect(swap.worsened).toContain("fish_target");
    expect(swap.scoreAfter).toBeLessThan(swap.scoreBefore);
  });

  it("returns NO_ALTERNATIVE with an explanation when nothing fits", () => {
    const input = plannerInput({ recipes: withoutRecipes("lunch-8") }); // 7 lunches for 7 days
    const result = generatePlan(input);
    if (!result.ok) throw new Error("expected a plan");
    const swap = swapSlot(input, result.items, 0, "lunch", 1);
    expect(swap).toMatchObject({
      ok: false,
      error: {
        code: "NO_ALTERNATIVE",
        diagnosis: { day: 0, slot: "lunch", considered: 6, excludedBy: { repeat: 6 } },
      },
    });
  });

  it("throws when the plan has no item at that slot (caller error)", () => {
    const { items } = plan();
    const partial = items.filter((i) => !(i.day === 0 && i.slot === "lunch"));
    expect(() => swapSlot(plannerInput(), partial, 0, "lunch", 1)).toThrow(/No plan item/);
  });
});

describe("explainPlan", () => {
  it("orders several new allergens by the day they are first offered", () => {
    const input = plannerInput({
      recipes: [...PLANNER_RECIPES, ...SPARE_MEALS],
      allergenStatus: { ...ALL_INTRODUCED, egg: "unknown", soy: "unknown" },
      locked: [
        { day: 0, slot: "breakfast", recipe: "breakfast-2" }, // egg on Monday
        { day: 4, slot: "lunch", recipe: "lunch-2" }, // soy (tofu) on Friday
      ],
    });
    const result = generatePlan(input);
    if (!result.ok) throw new Error("expected a plan");
    expect(explainPlan(input, result.items).newAllergens).toEqual([
      { allergen: "egg", firstDay: 0 },
      { allergen: "soy", firstDay: 4 },
    ]);
  });

  it("lists the week's allergens and when each new allergen is first offered", () => {
    const input = plannerInput({
      recipes: [...PLANNER_RECIPES, ...SPARE_MEALS],
      allergenStatus: { ...ALL_INTRODUCED, egg: "unknown" },
    });
    const result = generatePlan(input);
    if (!result.ok) throw new Error("expected a plan");
    const explanation = explainPlan(input, result.items);
    expect(explanation.score.total).toBeCloseTo(result.score.total);
    expect(explanation.allergens).toEqual(expect.arrayContaining(["egg", "milk", "gluten"]));
    const firstEgg = Math.min(
      ...result.items
        .filter((i) => ["breakfast-2", "breakfast-6"].includes(i.recipe))
        .map((i) => i.day),
    );
    expect(explanation.newAllergens).toEqual([{ allergen: "egg", firstDay: firstEgg }]);
  });
});
