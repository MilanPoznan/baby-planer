import { eq, getTableColumns, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_PLANNER_CONFIG } from "@/domain/config";
import { ALLERGENS } from "@/domain/enums";
import { CATALOG, FACTS, SEED, WEEK, allIntroduced } from "@/seed/planner-fixture";
import { addFeedback, createHousehold } from "./babies";
import type { Db } from "./client";
import { generateAndSavePlan } from "./planning";
import * as t from "./schema";
import { addManualShoppingItem, syncShoppingList } from "./shopping";
import { createFamily, dbError, openSeededDb } from "./test-db";

// A plan takes ~0.1 s locally, but several seconds on CI next to the 200-seed property tests.
vi.setConfig({ testTimeout: 60_000 });

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await openSeededDb());
}, 60_000);
afterAll(() => close());

const idOf = async (table: typeof t.recipe | typeof t.ingredient, slug: string) =>
  (await db.select({ id: table.id }).from(table).where(eq(table.slug, slug)))[0]!.id;

/** A minimal plan row (constraint tests only). */
const planValues = (householdId: string, babyId: string, weekStart = WEEK) => ({
  householdId,
  babyId,
  weekStart,
  stage: "12_18" as const,
  seed: 1,
  configSnapshot: DEFAULT_PLANNER_CONFIG,
  score: 0,
  scoreBreakdown: [],
});

describe("recipe_allergen view (allergens are derived, never stored — §6)", () => {
  it("matches the domain derivation for every seed recipe", async () => {
    const rows = await db
      .select({ slug: t.recipe.slug, allergen: t.recipeAllergen.allergen })
      .from(t.recipeAllergen)
      .innerJoin(t.recipe, eq(t.recipe.id, t.recipeAllergen.recipeId));
    const fromView = (slug: string) =>
      rows
        .filter((r) => r.slug === slug)
        .map((r) => r.allergen)
        .sort((a, b) => ALLERGENS.indexOf(a) - ALLERGENS.indexOf(b));
    for (const recipe of SEED.recipes) {
      expect(fromView(recipe.slug), recipe.slug).toEqual(FACTS.get(recipe.slug)!.allergens);
    }
  });

  it("the recipe table has no allergen column, and the view follows ingredient changes", async () => {
    expect(Object.keys(getTableColumns(t.recipe))).not.toContain("allergens");
    const recipe = SEED.recipes.find((r) => !FACTS.get(r.slug)!.allergens.includes("soy"))!;
    const first = recipe.ingredients[0]!.ingredient;
    const recipeId = await idOf(t.recipe, recipe.slug); // before the transaction: one connection
    const rolledBack = db.transaction(async (tx) => {
      await tx
        .update(t.ingredient)
        .set({ allergens: [...CATALOG.get(first)!.allergens, "soy"] })
        .where(eq(t.ingredient.slug, first));
      const soy = await tx
        .select()
        .from(t.recipeAllergen)
        .where(
          sql`${t.recipeAllergen.recipeId} = ${recipeId} AND ${t.recipeAllergen.allergen} = 'soy'`,
        );
      expect(soy).toHaveLength(1);
      tx.rollback();
    });
    await expect(rolledBack).rejects.toThrow(/rollback/i);
  });
});

describe("catalog constraints", () => {
  const ingredientRow = {
    slug: "test-sastojak",
    nameSr: "Test",
    category: "other" as const,
    allergens: [],
    defaultUnit: "g" as const,
    status: "unverified" as const,
  };

  it("rejects 'pinch' as an ingredient's default unit", async () => {
    expect(
      await dbError(db.insert(t.ingredient).values({ ...ingredientRow, defaultUnit: "pinch" })),
    ).toMatch(/ingredient_default_unit_not_pinch/);
  });

  it("requires an explicit allergen list on an ingredient (empty = none)", async () => {
    expect(
      await dbError(
        db.execute(sql`INSERT INTO ingredient (slug, name_sr, category, default_unit, status)
        VALUES ('bez-alergena', 'X', 'other', 'g', 'unverified')`),
      ),
    ).toMatch(/allergens/);
  });

  it("rejects unknown enum values", async () => {
    const recipeId = await idOf(t.recipe, SEED.recipes[0]!.slug);
    expect(
      await dbError(db.execute(sql`INSERT INTO recipe_meal_type VALUES (${recipeId}, 'brunch')`)),
    ).toMatch(/invalid input value for enum meal_type/);
  });

  it("keeps recipe slugs unique and system recipes without a household", async () => {
    const values = {
      slug: SEED.recipes[0]!.slug,
      name: "Kopija",
      prepMinutes: 10,
      baseServings: 1,
      main: "grain" as const,
      source: "system" as const,
    };
    expect(await dbError(db.insert(t.recipe).values(values))).toMatch(/recipe_slug_unique/);
    const householdId = await createHousehold(db, { name: "Test" });
    expect(
      await dbError(db.insert(t.recipe).values({ ...values, slug: "nova", householdId })),
    ).toMatch(/recipe_source_matches_owner/);
  });

  it("rejects a non-positive amount and the same ingredient twice in a recipe", async () => {
    const recipe = SEED.recipes[0]!;
    const recipeId = await idOf(t.recipe, recipe.slug);
    const ingredientId = await idOf(t.ingredient, recipe.ingredients[0]!.ingredient);
    const row = { recipeId, ingredientId, amount: 0, unit: "g" as const, position: 99 };
    expect(await dbError(db.insert(t.recipeIngredient).values(row))).toMatch(
      /recipe_ingredient_amount_positive/,
    );
    expect(await dbError(db.insert(t.recipeIngredient).values({ ...row, amount: 1 }))).toMatch(
      /recipe_ingredient_once/,
    );
  });
});

describe("plan constraints", () => {
  it("meals with meat per week: 5 by default, 0–14 allowed", async () => {
    const { babyId } = await createFamily(db);
    const [row] = await db.select().from(t.baby).where(eq(t.baby.id, babyId));
    expect(row?.meatMealsPerWeek).toBe(5);
    for (const meals of [-1, 15]) {
      expect(
        await dbError(
          db.update(t.baby).set({ meatMealsPerWeek: meals }).where(eq(t.baby.id, babyId)),
        ),
      ).toMatch(/baby_meat_meals_per_week_range/);
    }
  });

  it("a plan week starts on Monday", async () => {
    const { householdId, babyId } = await createFamily(db);
    expect(
      await dbError(db.insert(t.plan).values(planValues(householdId, babyId, "2026-12-08"))),
    ).toMatch(/plan_week_starts_monday/);
  });

  it("a plan belongs to the baby's own household", async () => {
    const { babyId } = await createFamily(db);
    const other = await createFamily(db);
    expect(await dbError(db.insert(t.plan).values(planValues(other.householdId, babyId)))).toMatch(
      /plan_baby_id_household_id_baby_id_household_id_fk/,
    );
  });

  it("allows one active plan per baby and week (archived ones are kept)", async () => {
    const { householdId, babyId } = await createFamily(db);
    const values = planValues(householdId, babyId);
    const [first] = await db.insert(t.plan).values(values).returning();
    expect(await dbError(db.insert(t.plan).values(values))).toMatch(/plan_one_active_per_week/);
    await db.update(t.plan).set({ status: "archived" }).where(eq(t.plan.id, first!.id));
    await expect(db.insert(t.plan).values(values)).resolves.toBeDefined();
  });

  it("a plan item is one of 7 days and each (day, slot) is filled once", async () => {
    const { householdId, babyId } = await createFamily(db);
    const [plan] = await db.insert(t.plan).values(planValues(householdId, babyId)).returning();
    const item = {
      planId: plan!.id,
      day: 0,
      slot: "lunch" as const,
      recipeId: await idOf(t.recipe, SEED.recipes[0]!.slug),
    };
    await db.insert(t.planItem).values(item);
    expect(await dbError(db.insert(t.planItem).values(item))).toMatch(/plan_item_one_per_slot/);
    expect(await dbError(db.insert(t.planItem).values({ ...item, day: 7 }))).toMatch(
      /plan_item_day_in_week/,
    );
  });
});

describe("shopping list constraints", () => {
  it("one plan line per ingredient and unit; manual items need a label", async () => {
    const { householdId, babyId } = await createFamily(db);
    const [plan] = await db.insert(t.plan).values(planValues(householdId, babyId)).returning();
    const line = {
      planId: plan!.id,
      householdId,
      ingredientId: await idOf(t.ingredient, SEED.ingredients[0]!.slug),
      amount: 100,
      unit: "g" as const,
      category: "vegetable" as const,
      source: "plan" as const,
    };
    await db.insert(t.shoppingItem).values(line);
    expect(await dbError(db.insert(t.shoppingItem).values(line))).toMatch(
      /shopping_item_plan_line/,
    );
    expect(
      await dbError(db.insert(t.shoppingItem).values({ ...line, ingredientId: null })),
    ).toMatch(/shopping_item_source_fields/);
    expect(
      await dbError(db.insert(t.shoppingItem).values({ ...line, source: "manual", label: null })),
    ).toMatch(/shopping_item_source_fields/);
    const manual = { ...line, source: "manual" as const, label: "Pelene" };
    await db.insert(t.shoppingItem).values([manual, manual]); // the same manual item twice is fine
  });
});

describe("deleting a household (account deletion, M7)", () => {
  it("removes all of its data and nothing else", async () => {
    const statuses = allIntroduced({ peanut: "avoid" });
    const keep = await createFamily(db, { statuses });
    const gone = await createFamily(db, { statuses });
    for (const { babyId } of [keep, gone]) {
      const result = await generateAndSavePlan(db, { babyId, weekStart: WEEK, seed: 3 });
      if (!result.ok) throw new Error(result.error.code);
      await syncShoppingList(db, result.planId);
      await addManualShoppingItem(db, result.planId, { label: "Pelene" });
      await addFeedback(db, {
        babyId,
        recipe: result.items[0]!.recipe,
        rating: "loved",
        givenOn: WEEK,
      });
    }
    const count = async (table: typeof t.plan | typeof t.planItem | typeof t.shoppingItem) =>
      (await db.select({ n: sql<number>`count(*)::int` }).from(table))[0]!.n;
    const before = {
      plans: await count(t.plan),
      items: await count(t.planItem),
      catalog: (await db.select().from(t.ingredient)).length,
    };

    await db.delete(t.household).where(eq(t.household.id, gone.householdId));

    expect(await db.select().from(t.baby).where(eq(t.baby.id, gone.babyId))).toEqual([]);
    expect(
      await db.select().from(t.mealFeedback).where(eq(t.mealFeedback.babyId, gone.babyId)),
    ).toEqual([]);
    expect(
      await db
        .select()
        .from(t.shoppingItem)
        .where(eq(t.shoppingItem.householdId, gone.householdId)),
    ).toEqual([]);
    expect(await count(t.plan)).toBe(before.plans - 1);
    expect(await count(t.planItem)).toBe(before.items - 35);
    expect((await db.select().from(t.ingredient)).length).toBe(before.catalog);
    expect(await db.select().from(t.baby).where(eq(t.baby.id, keep.babyId))).toHaveLength(1);
  });
});
