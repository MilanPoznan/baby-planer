import { describe, expect, it } from "vitest";
import {
  ALL_INTRODUCED,
  LIGHT_CONFIG,
  PLANNER_RECIPES,
  WEEK_START,
  extraRecipe,
  plannerInput,
  uses,
} from "./__fixtures__/planner";
import { prepareContext, type PlannerInput } from "./context";
import { addDays } from "./dates";
import { PlanState, diagnoseSlot, planViolation, slotViolation, violation } from "./rules";

function setup(overrides: Partial<PlannerInput> = {}) {
  const ctx = prepareContext(plannerInput(overrides));
  const get = (slug: string) => ctx.bySlug.get(slug)!;
  return { ctx, get, state: new PlanState() };
}

describe("slotViolation", () => {
  it("returns the recipe's safety rule first", () => {
    const { ctx, get } = setup({ excludedIngredients: ["tofu"] });
    expect(slotViolation(get("lunch-2"), 0, "lunch", ctx)).toBe("excluded_ingredient");
  });

  it("requires the slot's meal type; snacks fit both snack slots", () => {
    const { ctx, get } = setup();
    expect(slotViolation(get("lunch-1"), 0, "dinner", ctx)).toBe("meal_type");
    expect(slotViolation(get("snack-1"), 0, "snack_am", ctx)).toBeNull();
    expect(slotViolation(get("snack-1"), 0, "snack_pm", ctx)).toBeNull();
  });

  it("allows a new allergen only at breakfast, morning snack or lunch", () => {
    const { ctx, get } = setup({ allergenStatus: { ...ALL_INTRODUCED, egg: "unknown" } });
    expect(slotViolation(get("breakfast-2"), 0, "breakfast", ctx)).toBeNull();
    expect(slotViolation(get("dinner-1"), 0, "dinner", ctx)).toBe("new_allergen_slot");
  });

  it("limits prep time on weekdays only: 40 min for meals, 15 for snacks", () => {
    const long = extraRecipe("slow", { prepMinutes: 41, ingredients: uses("junetina", "paprika") });
    const snack = extraRecipe("slow-snack", {
      mealTypes: ["snack"],
      prepMinutes: 16,
      ingredients: uses("banana", "jabuka"),
    });
    const { ctx, get } = setup({ recipes: [long, snack] });
    expect(slotViolation(get("slow"), 4, "lunch", ctx)).toBe("prep_time"); // Friday
    expect(slotViolation(get("slow"), 5, "lunch", ctx)).toBeNull(); // Saturday
    expect(slotViolation(get("slow-snack"), 0, "snack_am", ctx)).toBe("prep_time");
    expect(slotViolation(get("slow-snack"), 6, "snack_pm", ctx)).toBeNull();
  });

  it("does not offer a refused recipe for 14 days", () => {
    const feedback = [
      { recipe: "lunch-1", rating: "refused" as const, givenOn: addDays(WEEK_START, -10) },
    ];
    const { ctx, get } = setup({ feedback });
    expect(slotViolation(get("lunch-1"), 3, "lunch", ctx)).toBe("refused_cooldown"); // day 13 after
    expect(slotViolation(get("lunch-1"), 4, "lunch", ctx)).toBeNull(); // day 14 after
  });
});

describe("planViolation", () => {
  it("never repeats a recipe on the same day", () => {
    const { ctx, get, state } = setup();
    state.place(0, "snack_am", get("snack-1"));
    expect(planViolation(get("snack-1"), 0, "snack_pm", state, ctx)).toBe("same_day");
  });

  it("meals appear once a week; snacks up to twice", () => {
    const { ctx, get, state } = setup();
    state.place(0, "lunch", get("lunch-1"));
    expect(planViolation(get("lunch-1"), 3, "lunch", state, ctx)).toBe("repeat");
    state.place(0, "snack_am", get("snack-1"));
    expect(planViolation(get("snack-1"), 2, "snack_am", state, ctx)).toBeNull();
    state.place(2, "snack_am", get("snack-1"));
    expect(planViolation(get("snack-1"), 4, "snack_pm", state, ctx)).toBe("repeat");
  });

  it("a loved meal may appear twice when the household allows it", () => {
    const feedback = [
      { recipe: "lunch-1", rating: "loved" as const, givenOn: addDays(WEEK_START, -1) },
    ];
    const config = { ...LIGHT_CONFIG, allowLovedTwicePerWeek: true };
    const { ctx, get, state } = setup({ feedback, config });
    state.place(0, "lunch", get("lunch-1"));
    expect(planViolation(get("lunch-1"), 3, "lunch", state, ctx)).toBeNull();
    state.place(3, "lunch", get("lunch-1"));
    expect(planViolation(get("lunch-1"), 5, "lunch", state, ctx)).toBe("repeat");
  });

  it("respects per-ingredient weekly limits (canned tuna once a week)", () => {
    const tuna1 = extraRecipe("tuna-1", { main: "fish", ingredients: uses("tuna", "paprika") });
    const tuna2 = extraRecipe("tuna-2", { main: "fish", ingredients: uses("tuna", "sargarepa") });
    const { ctx, get, state } = setup({ recipes: [tuna1, tuna2] });
    expect(planViolation(get("tuna-1"), 0, "lunch", state, ctx)).toBeNull();
    state.place(0, "lunch", get("tuna-1"));
    expect(planViolation(get("tuna-2"), 3, "lunch", state, ctx)).toBe("weekly_limit");
  });

  it("forbids the same main in the same slot on neighboring days (not for snacks)", () => {
    const { ctx, get, state } = setup();
    state.place(2, "lunch", get("lunch-1")); // meat on Wednesday
    expect(planViolation(get("lunch-5"), 1, "lunch", state, ctx)).toBe("same_main_consecutive");
    expect(planViolation(get("lunch-5"), 3, "lunch", state, ctx)).toBe("same_main_consecutive");
    expect(planViolation(get("lunch-5"), 4, "lunch", state, ctx)).toBeNull();
    state.place(2, "snack_am", get("snack-1"));
    expect(planViolation(get("snack-3"), 3, "snack_am", state, ctx)).toBeNull(); // same main, snack
  });

  it("lunch and dinner of the same day have different mains", () => {
    const { ctx, get, state } = setup();
    state.place(0, "lunch", get("lunch-3")); // vegetable
    expect(planViolation(get("dinner-4"), 0, "dinner", state, ctx)).toBe("lunch_dinner_same_main");
    const other = setup();
    other.state.place(1, "dinner", other.get("dinner-4"));
    expect(planViolation(other.get("lunch-3"), 1, "lunch", other.state, other.ctx)).toBe(
      "lunch_dinner_same_main",
    );
  });

  describe("new allergen spacing (§7)", () => {
    const status = { ...ALL_INTRODUCED, egg: "unknown" as const, milk: "unknown" as const };

    it("first appearances of different new allergens are at least 3 days apart", () => {
      const { ctx, get, state } = setup({ allergenStatus: status });
      state.place(0, "breakfast", get("breakfast-2")); // egg on Monday
      expect(planViolation(get("breakfast-3"), 2, "breakfast", state, ctx)).toBe(
        "new_allergen_gap",
      ); // milk Wed
      expect(planViolation(get("breakfast-3"), 3, "breakfast", state, ctx)).toBeNull(); // milk Thu
    });

    it("the same new allergen may repeat inside the window", () => {
      const { ctx, get, state } = setup({ allergenStatus: status });
      state.place(0, "breakfast", get("breakfast-2"));
      expect(planViolation(get("breakfast-6"), 2, "breakfast", state, ctx)).toBeNull();
    });

    it("an earlier placement moves the first appearance and is re-checked", () => {
      const { ctx, get, state } = setup({ allergenStatus: status });
      state.place(3, "breakfast", get("breakfast-3")); // milk Thursday
      expect(planViolation(get("breakfast-2"), 0, "breakfast", state, ctx)).toBeNull(); // egg Mon (3 days)
      expect(planViolation(get("breakfast-2"), 1, "breakfast", state, ctx)).toBe(
        "new_allergen_gap",
      );
    });

    it("also keeps the gap to the last introduction before the plan", () => {
      const { ctx, get, state } = setup({
        allergenStatus: status,
        lastAllergenIntroducedOn: addDays(WEEK_START, -1),
      });
      expect(planViolation(get("breakfast-2"), 1, "breakfast", state, ctx)).toBe(
        "new_allergen_gap",
      );
      expect(planViolation(get("breakfast-2"), 2, "breakfast", state, ctx)).toBeNull();
    });
  });
});

describe("violation + diagnoseSlot", () => {
  it("combines slot and plan rules", () => {
    const { ctx, get, state } = setup();
    expect(violation(get("lunch-1"), 0, "breakfast", state, ctx)).toBe("meal_type");
    state.place(0, "lunch", get("lunch-1"));
    expect(violation(get("lunch-1"), 1, "lunch", state, ctx)).toBe("repeat");
    expect(violation(get("lunch-2"), 1, "lunch", state, ctx)).toBeNull();
  });

  it("counts, per rule, why recipes of the slot's meal type are excluded", () => {
    const { ctx, get, state } = setup({ allergenStatus: { ...ALL_INTRODUCED, fish: "avoid" } });
    state.place(0, "lunch", get("lunch-1"));
    const d = diagnoseSlot(1, "lunch", state, ctx);
    expect(d).toEqual({
      day: 1,
      slot: "lunch",
      considered: 8,
      excludedBy: { allergen: 2, repeat: 1, same_main_consecutive: 1 },
    });
    expect(diagnoseSlot(1, "lunch", state, ctx, "lunch-2").considered).toBe(7);
  });

  it("PlanState exposes uses and first days of new allergens", () => {
    const { ctx, get, state } = setup({ allergenStatus: { ...ALL_INTRODUCED, egg: "unknown" } });
    state.place(4, "breakfast", get("breakfast-2"));
    state.place(2, "breakfast", get("breakfast-6"));
    expect(state.daysUsed("breakfast-2")).toEqual([4]);
    expect(state.daysUsed("lunch-1")).toEqual([]);
    expect(state.newAllergenFirstDays()).toEqual(new Map([["egg", 2]]));
    expect(ctx.infos).toHaveLength(PLANNER_RECIPES.length);
  });
});
