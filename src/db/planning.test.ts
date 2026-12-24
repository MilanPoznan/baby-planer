import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_PLANNER_CONFIG } from "@/domain/config";
import type { PlanItem } from "@/domain/context";
import { addDays } from "@/domain/dates";
import type { Slot } from "@/domain/enums";
import { explainPlan, generatePlan } from "@/domain/planner";
import { FACTS, RECIPES, SEED, WEEK, allIntroduced, seedInput } from "@/seed/planner-fixture";
import {
  addFeedback,
  excludeIngredient,
  loadPlannerProfile,
  logAllergenEvent,
  setAllergenStatuses,
  setIntroductionPaused,
  setMeatMealsPerWeek,
} from "./babies";
import { loadIngredientsBySlugs, loadRecipeBySlug } from "./catalog";
import type { Db } from "./client";
import {
  generateAndSavePlan,
  loadPlannerInput,
  loadWeekPlan,
  regeneratePlan,
  setMealLocked,
  swapPlanMeal,
} from "./planning";
import { loadActivePlan, loadPlan, updatePlanItem } from "./plans";
import * as t from "./schema";
import { PARENT_A, PARENT_B, createFamily, openSeededDb } from "./test-db";

// A plan takes ~0.1 s locally, but several seconds on CI next to the 200-seed property tests.
vi.setConfig({ testTimeout: 60_000 });

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await openSeededDb());
}, 60_000);
afterAll(() => close());

const STATUSES = allIntroduced({ peanut: "avoid" }); // the pilot test profile (`pnpm plan`)

async function generated(babyId: string, seed = 7) {
  const result = await generateAndSavePlan(db, {
    babyId,
    weekStart: WEEK,
    seed,
    generatedBy: PARENT_A,
  });
  if (!result.ok) throw new Error(`expected a plan, got ${result.error.code}`);
  return result;
}

const planned = (items: readonly PlanItem[]): PlanItem[] =>
  items.map(({ day, slot, recipe, locked }) => ({ day, slot, recipe, locked }));

describe("planner profile from the database", () => {
  it("maps the baby to the planner input: stage and age on the Monday, statuses, defaults", async () => {
    const { babyId, householdId } = await createFamily(db, { statuses: STATUSES });
    expect(await loadPlannerProfile(db, babyId, WEEK)).toEqual({
      ok: true,
      householdId,
      meatMealsPerWeek: 5,
      profile: {
        stage: "12_18",
        ageMonths: 14,
        allergenStatus: STATUSES,
        lastAllergenIntroducedOn: null,
        allergenIntroductionPaused: false,
        excludedIngredients: [],
        feedback: [],
      },
    });
  });

  it("explains a missing baby and an age without a stage; a manual stage wins over age", async () => {
    expect(await loadPlannerProfile(db, "00000000-0000-4000-8000-000000000000", WEEK)).toEqual({
      ok: false,
      error: { code: "BABY_NOT_FOUND", babyId: "00000000-0000-4000-8000-000000000000" },
    });
    const young = await createFamily(db, { birthDate: "2026-09-01" });
    expect(await loadPlannerProfile(db, young.babyId, WEEK)).toMatchObject({
      ok: false,
      error: { code: "AGE_OUT_OF_RANGE", ageMonths: 3 },
    });
    const manual = await createFamily(db, { birthDate: "2026-09-01", stageOverride: "12_18" });
    expect(await loadPlannerProfile(db, manual.babyId, WEEK)).toMatchObject({
      ok: true,
      profile: { stage: "12_18", ageMonths: 3 },
    });
  });

  it("the last introduction is the latest log entry before the week (§7); feedback oldest first", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    await logAllergenEvent(db, { babyId, allergen: "egg", occurredOn: addDays(WEEK, -10) });
    await logAllergenEvent(db, { babyId, allergen: "fish", occurredOn: addDays(WEEK, -2) });
    await logAllergenEvent(db, { babyId, allergen: "soy", occurredOn: addDays(WEEK, 1) }); // in the week
    const recipe = SEED.recipes[0]!.slug;
    await addFeedback(db, { babyId, recipe, rating: "ok", givenOn: addDays(WEEK, -1) });
    await addFeedback(db, { babyId, recipe, rating: "loved", givenOn: addDays(WEEK, -30) });
    const result = await loadPlannerProfile(db, babyId, WEEK);
    expect(result).toMatchObject({
      ok: true,
      profile: {
        lastAllergenIntroducedOn: addDays(WEEK, -2),
        feedback: [
          { recipe, rating: "loved", givenOn: addDays(WEEK, -30) },
          { recipe, rating: "ok", givenOn: addDays(WEEK, -1) },
        ],
      },
    });
  });

  it("two ratings on the same day: the one entered last counts (§8)", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    const recipe = (await generated(babyId)).items.find((i) => i.slot === "dinner")!.recipe;
    const givenOn = addDays(WEEK, -1);
    await addFeedback(db, { babyId, recipe, rating: "loved", givenOn });
    await addFeedback(db, { babyId, recipe, rating: "refused", givenOn });
    const profile = await loadPlannerProfile(db, babyId, WEEK);
    expect(profile.ok && profile.profile.feedback.map((f) => f.rating)).toEqual([
      "loved",
      "refused",
    ]);
    expect((await generated(babyId)).items.map((i) => i.recipe)).not.toContain(recipe);
  });

  it("the insertion order decides even when both ratings share created_at (one transaction)", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    const slug = SEED.recipes[0]!.slug;
    const [row] = await db
      .select({ id: t.recipe.id })
      .from(t.recipe)
      .where(eq(t.recipe.slug, slug));
    const shared = { babyId, recipeId: row!.id, givenOn: addDays(WEEK, -1), createdAt: new Date() };
    // Ids in the opposite order, so ordering by created_at and then id would pick "loved".
    await db.insert(t.mealFeedback).values([
      { ...shared, id: "ffffffff-ffff-4fff-bfff-ffffffffffff", rating: "loved" },
      { ...shared, id: "00000000-0000-4000-8000-000000000000", rating: "refused" },
    ]);
    const profile = await loadPlannerProfile(db, babyId, WEEK);
    expect(profile.ok && profile.profile.feedback.map((f) => f.rating)).toEqual([
      "loved",
      "refused",
    ]);
  });
});

describe("a plan generated from the database (M3 done criterion)", () => {
  it("is saved and loads back exactly; the config used is stored with it", async () => {
    const { babyId, householdId } = await createFamily(db, { statuses: STATUSES });
    const result = await generated(babyId);
    const stored = await loadPlan(db, result.planId);
    expect(stored).toMatchObject({
      householdId,
      babyId,
      weekStart: WEEK,
      stage: "12_18",
      seed: 7,
      status: "active",
      config: DEFAULT_PLANNER_CONFIG,
      score: result.score,
    });
    expect(planned(stored!.items)).toEqual(result.items);
    expect(stored!.items.every((i) => i.status === "planned" && i.swappedFrom === null)).toBe(true);
  });

  it("the same seed reproduces the same plan from the stored seed and config", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    const stored = (await loadPlan(db, (await generated(babyId, 11)).planId))!;
    const input = await loadPlannerInput(db, {
      babyId,
      weekStart: stored.weekStart,
      seed: stored.seed,
      config: stored.config,
    });
    if (!input.ok) throw new Error(input.error.code);
    const again = generatePlan(input.input);
    if (!again.ok) throw new Error(again.error.code);
    expect(again.items).toEqual(planned(stored.items));
    expect(again.score).toEqual(stored.score);
  });

  it("equals the plan made from the JSON seed for the same profile and seed (nothing lost on the way)", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    for (const seed of [1, 7, 42]) {
      const fromJson = generatePlan(seedInput({ allergenStatus: STATUSES, seed }));
      if (!fromJson.ok) throw new Error(fromJson.error.code);
      expect((await generated(babyId, seed)).items).toEqual(fromJson.items);
    }
  });

  it("follows the baby profile in the database: avoided, excluded, refused, paused", async () => {
    const reference = await generated((await createFamily(db, { statuses: STATUSES })).babyId);
    const refused = reference.items.find((i) => i.slot === "lunch")!.recipe;
    // An ingredient from the plan that only a few recipes use (excluding it leaves enough recipes).
    const uses = (slug: string) =>
      SEED.recipes.filter((r) => r.ingredients.some((i) => i.ingredient === slug)).length;
    const excluded = reference.items
      .flatMap((i) => SEED.recipes.find((r) => r.slug === i.recipe)!.ingredients)
      .map((i) => i.ingredient)
      .find((slug) => uses(slug) <= 4)!;

    const { babyId } = await createFamily(db, {
      statuses: allIntroduced({ peanut: "avoid", egg: "unknown" }),
    });
    await excludeIngredient(db, babyId, excluded, "dislike");
    await addFeedback(db, {
      babyId,
      recipe: refused,
      rating: "refused",
      givenOn: addDays(WEEK, -1),
    });
    await setIntroductionPaused(db, babyId, true);

    const plan = await generated(babyId);
    const recipes = plan.items.map((i) => SEED.recipes.find((r) => r.slug === i.recipe)!);
    expect(recipes.filter((r) => FACTS.get(r.slug)!.allergens.includes("peanut"))).toEqual([]);
    expect(recipes.filter((r) => FACTS.get(r.slug)!.allergens.includes("egg"))).toEqual([]);
    expect(recipes.filter((r) => r.ingredients.some((i) => i.ingredient === excluded))).toEqual([]);
    expect(recipes.map((r) => r.slug)).not.toContain(refused);
  });
});

describe("meals with meat per week (household setting, §5.2)", () => {
  it("goes into the planner config and is stored with the plan; 0 turns the goal off", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES, meatMealsPerWeek: 3 });
    const meatLine = (score: { lines: { rule: string }[] }) =>
      score.lines.find((l) => l.rule === "meat_weekly");
    const three = (await loadPlan(db, (await generated(babyId)).planId))!;
    expect(three.config).toEqual({ ...DEFAULT_PLANNER_CONFIG, meatMealsPerWeekMin: 3 });
    expect(meatLine(three.score)).toMatchObject({ target: 3, met: true });

    await setMeatMealsPerWeek(db, babyId, 0);
    const off = (await loadPlan(db, (await generated(babyId, 8)).planId))!;
    expect(off.config.meatMealsPerWeekMin).toBe(0);
    expect(meatLine(off.score)).toMatchObject({ target: 0, met: true, points: 0 });
  });

  it("the default of 5 gives 5 meat meals and meat, fish or egg every day", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    const { score } = await generated(babyId);
    expect(score.lines.find((l) => l.rule === "meat_weekly")).toMatchObject({
      actual: 5,
      met: true,
    });
    expect(score.lines.find((l) => l.rule === "animal_source_daily")?.met).toBe(true);
  });
});

describe("changing and regenerating a saved plan", () => {
  it("records a swap, a lock and a cooked meal on one slot", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    const { planId, items } = await generated(babyId);
    const before = items.find((i) => i.day === 2 && i.slot === "dinner")!.recipe;
    const other = items.find((i) => i.slot === "dinner" && i.recipe !== before)!.recipe;
    await updatePlanItem(db, planId, 2, "dinner", { recipe: other, locked: true }, PARENT_A);
    await updatePlanItem(db, planId, 2, "dinner", { status: "cooked", note: "Pojela sve" });
    const item = (await loadPlan(db, planId))!.items.find(
      (i) => i.day === 2 && i.slot === "dinner",
    );
    expect(item).toMatchObject({
      recipe: other,
      swappedFrom: before,
      locked: true,
      status: "cooked",
      note: "Pojela sve",
    });
  });

  it("regenerating a week archives the old plan and keeps its locked slots", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    const first = await generated(babyId, 7);
    const locked = first.items.find((i) => i.day === 4 && i.slot === "lunch")!;
    await updatePlanItem(db, first.planId, 4, "lunch", { locked: true });

    const second = await generated(babyId, 8);
    expect((await loadPlan(db, first.planId))!.status).toBe("archived");
    const active = (await loadActivePlan(db, babyId, WEEK))!;
    expect(active.id).toBe(second.planId);
    expect(active.items.find((i) => i.day === 4 && i.slot === "lunch")).toMatchObject({
      recipe: locked.recipe,
      locked: true,
    });
    expect(active.items.filter((i) => i.locked)).toHaveLength(1);
  });

  it("returns the planner's explanation instead of saving when the rules leave a slot empty", async () => {
    const { babyId } = await createFamily(db, {
      statuses: allIntroduced({ milk: "avoid", gluten: "avoid", egg: "avoid" }),
    });
    const result = await generateAndSavePlan(db, { babyId, weekStart: WEEK, seed: 1 });
    expect(result).toMatchObject({ ok: false, error: { code: "NOT_ENOUGH_RECIPES" } });
    expect(await loadActivePlan(db, babyId, WEEK)).toBeNull();
  });
});

describe("plan screen", () => {
  it("a week without a plan has none; a saved plan shows its meals, goals and no marks", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    const baby = { id: babyId, statuses: STATUSES };
    expect(await loadWeekPlan(db, baby, WEEK)).toBeNull();

    const result = await generated(babyId);
    const week = (await loadWeekPlan(db, baby, WEEK))!;
    expect(week.id).toBe(result.planId);
    expect(
      week.meals.map(({ day, slot, recipe, locked }) => ({
        day,
        slot,
        recipe: recipe.slug,
        locked,
      })),
    ).toEqual(result.items);
    const first = week.meals[0]!;
    expect(first.recipe).toEqual({
      slug: first.recipe.slug,
      name: RECIPES.get(first.recipe.slug)!.name,
      prepMinutes: RECIPES.get(first.recipe.slug)!.prepMinutes,
    });
    expect(
      week.meals.every((m) => m.newAllergens.length === 0 && m.blockedAllergens.length === 0),
    ).toBe(true);
    expect(week.firstOffered).toEqual([]);
    expect(week.goals.length).toBeGreaterThan(0);
    expect(week.goals.every((g) => g.met !== null)).toBe(true);
  });

  it("marks use the current statuses: a later reaction flags the meal, unknown is offered first", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    await generated(babyId);
    const withEgg = (slug: string) => FACTS.get(slug)!.allergens.includes("egg");

    const reaction = (await loadWeekPlan(
      db,
      { id: babyId, statuses: { ...STATUSES, egg: "reaction" } },
      WEEK,
    ))!;
    const eggMeals = reaction.meals.filter((m) => withEgg(m.recipe.slug));
    expect(eggMeals.length).toBeGreaterThan(0);
    expect(eggMeals.every((m) => m.blockedAllergens.includes("egg"))).toBe(true);
    expect(reaction.meals.filter((m) => m.blockedAllergens.length > 0)).toEqual(eggMeals);

    const unknown = (await loadWeekPlan(
      db,
      { id: babyId, statuses: { ...STATUSES, egg: "unknown" } },
      WEEK,
    ))!;
    expect(unknown.firstOffered).toEqual([
      { allergen: "egg", day: Math.min(...eggMeals.map((m) => m.day)) },
    ]);
  });

  it("loads one recipe by slug with its ingredients; an unknown slug is null", async () => {
    const slug = "ovsena-kasa-sa-bananom";
    const record = (await loadRecipeBySlug(db, slug))!;
    // The legacy prototype id stays in the JSON only.
    expect({ ...record.recipe, legacyId: "d01" }).toEqual(RECIPES.get(slug));
    expect(await loadRecipeBySlug(db, "nema-ga")).toBeNull();
    const ingredients = await loadIngredientsBySlugs(
      db,
      record.recipe.ingredients.map((i) => i.ingredient),
    );
    expect(ingredients.map((i) => i.slug)).toEqual(
      SEED.ingredients
        .filter((i) => record.recipe.ingredients.some((r) => r.ingredient === i.slug))
        .map((i) => i.slug)
        .sort(),
    );
    expect(await loadIngredientsBySlugs(db, [])).toEqual([]);
  });
});

describe("swap, lock and regenerate from the plan screen (§4.6, §4.7)", () => {
  const at = <T extends PlanItem>(items: readonly T[], day: number, slot: Slot): T =>
    items.find((i) => i.day === day && i.slot === slot)!;

  it("a swap changes one meal, remembers the old recipe and stores the new score", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    const { planId, items } = await generated(babyId);
    const before = at(items, 3, "lunch");

    const swap = await swapPlanMeal(db, {
      planId,
      day: 3,
      slot: "lunch",
      seed: 5,
      changedBy: PARENT_B,
    });
    if (!swap.ok) throw new Error(swap.error.code);
    expect(swap.previous).toEqual({ slug: before.recipe, name: RECIPES.get(before.recipe)!.name });
    expect(swap.next.slug).not.toBe(before.recipe);
    expect(swap.next.name).toBe(RECIPES.get(swap.next.slug)!.name);

    const stored = (await loadPlan(db, planId))!;
    expect(at(stored.items, 3, "lunch")).toMatchObject({
      recipe: swap.next.slug,
      swappedFrom: before.recipe,
    });
    const changed = stored.items.filter((i, n) => i.recipe !== items[n]!.recipe);
    expect(changed).toHaveLength(1);
    const loaded = await loadPlannerInput(db, { babyId, weekStart: WEEK, seed: 7 });
    if (!loaded.ok) throw new Error(loaded.error.code);
    expect(stored.score).toEqual(explainPlan(loaded.input, planned(stored.items)).score);
  });

  it("a meal marked unsafe after planning is swapped for one without the allergen", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    const { planId, items } = await generated(babyId);
    const eggMeal = items.find((i) => FACTS.get(i.recipe)!.allergens.includes("egg"))!;
    await setAllergenStatuses(db, babyId, { egg: "reaction" });

    const swap = await swapPlanMeal(db, { planId, day: eggMeal.day, slot: eggMeal.slot, seed: 1 });
    if (!swap.ok) throw new Error(swap.error.code);
    expect(FACTS.get(swap.next.slug)!.allergens).not.toContain("egg");
  });

  it("a locked meal is not swapped; unlocking allows it again", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    const { planId } = await generated(babyId);
    expect(await setMealLocked(db, { planId, day: 0, slot: "dinner", locked: true })).toEqual({
      ok: true,
    });
    expect(await swapPlanMeal(db, { planId, day: 0, slot: "dinner", seed: 1 })).toEqual({
      ok: false,
      error: { code: "MEAL_LOCKED" },
    });
    await setMealLocked(db, { planId, day: 0, slot: "dinner", locked: false });
    expect((await swapPlanMeal(db, { planId, day: 0, slot: "dinner", seed: 1 })).ok).toBe(true);
  });

  it("regenerating keeps locked meals; the replaced plan can't be changed any more", async () => {
    const { babyId } = await createFamily(db, { statuses: STATUSES });
    const first = await generated(babyId);
    await setMealLocked(db, { planId: first.planId, day: 5, slot: "lunch", locked: true });

    const second = await regeneratePlan(db, {
      planId: first.planId,
      seed: 99,
      generatedBy: PARENT_B,
    });
    if (!second.ok) throw new Error(second.error.code);
    expect(second.planId).not.toBe(first.planId);
    expect(at(second.items, 5, "lunch")).toMatchObject({
      recipe: at(first.items, 5, "lunch").recipe,
      locked: true,
    });

    const stale = { ok: false, error: { code: "PLAN_NOT_ACTIVE" } };
    expect(
      await swapPlanMeal(db, { planId: first.planId, day: 1, slot: "lunch", seed: 1 }),
    ).toEqual(stale);
    expect(
      await setMealLocked(db, { planId: first.planId, day: 1, slot: "lunch", locked: true }),
    ).toEqual(stale);
    expect(await regeneratePlan(db, { planId: first.planId, seed: 1 })).toEqual({
      ...stale,
      warnings: [],
    });
  });
});
