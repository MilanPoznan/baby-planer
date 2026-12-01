import { eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadSeed, type Seed } from "@/seed/load";
import { createHousehold } from "./babies";
import { loadIngredients, loadPlannableRecipes, loadSystemRecipes } from "./catalog";
import type { Db } from "./client";
import { openPglite } from "./pglite";
import * as t from "./schema";
import { normalizeSeedRecipe, seedDatabase } from "./seed";

// A plan takes ~0.1 s locally, but several seconds on CI next to the 200-seed property tests.
vi.setConfig({ testTimeout: 60_000 });

let db: Db;
let close: () => Promise<void>;
let householdId: string;
beforeAll(async () => {
  ({ db, close } = await openPglite());
  householdId = await createHousehold(db, { name: "Test" });
}, 60_000);
afterAll(() => close());

const recipeIds = async () =>
  new Map(
    (await db.select({ id: t.recipe.id, slug: t.recipe.slug }).from(t.recipe)).map((r) => [
      r.slug,
      r.id,
    ]),
  );

describe("seeding the database from data/seed", () => {
  it("writes every ingredient and recipe, and reads them back unchanged (lossless mapping)", async () => {
    const seed = loadSeed();
    expect(await seedDatabase(db, seed)).toEqual({
      ingredients: { inserted: 73, updated: 0, unchanged: 0 },
      recipes: { inserted: 92, updated: 0, unchanged: 0, archived: 0 },
    });
    const bySlug = <T extends { slug: string }>(items: readonly T[]) =>
      [...items].sort((a, b) => (a.slug < b.slug ? -1 : 1));
    expect(await loadIngredients(db, null)).toEqual(bySlug(seed.ingredients));
    expect((await loadSystemRecipes(db)).map((r) => r.recipe)).toEqual(
      bySlug(seed.recipes.map(normalizeSeedRecipe)),
    );
  });

  it("is idempotent: a second run changes nothing and keeps the ids", async () => {
    const before = await recipeIds();
    expect(await seedDatabase(db, loadSeed())).toEqual({
      ingredients: { inserted: 0, updated: 0, unchanged: 73 },
      recipes: { inserted: 0, updated: 0, unchanged: 92, archived: 0 },
    });
    expect(await recipeIds()).toEqual(before);
  });

  it("updates a changed recipe in place (same id, new content)", async () => {
    const seed = loadSeed();
    const recipe = seed.recipes[0]!;
    recipe.name = `${recipe.name} (izmenjeno)`;
    recipe.ingredients[0]!.amount += 10;
    recipe.steps.push("Novi korak.");
    const before = await recipeIds();

    expect((await seedDatabase(db, seed)).recipes).toMatchObject({ updated: 1, unchanged: 91 });
    expect(await recipeIds()).toEqual(before);
    const stored = (await loadSystemRecipes(db)).find((r) => r.recipe.slug === recipe.slug)!;
    expect(stored.recipe).toEqual(normalizeSeedRecipe(recipe));

    await seedDatabase(db, loadSeed()); // back to the real seed
  });

  it("archives a recipe removed from data/seed (old plans may point to it) and revives it when it returns", async () => {
    const seed = loadSeed();
    const [removed] = seed.recipes.splice(5, 1);
    expect((await seedDatabase(db, seed)).recipes.archived).toBe(1);
    const [row] = await db.select().from(t.recipe).where(eq(t.recipe.slug, removed!.slug));
    expect(row?.status).toBe("archived");
    const plannable = await loadPlannableRecipes(db, householdId);
    expect(plannable.map((r) => r.recipe.slug)).not.toContain(removed!.slug);

    expect((await seedDatabase(db, loadSeed())).recipes).toMatchObject({ updated: 1, archived: 0 });
    expect((await loadPlannableRecipes(db, householdId)).length).toBe(92);
  });

  it("validates the whole set first and writes nothing when something is wrong", async () => {
    const empty = await openPglite();
    try {
      const seed: Seed = loadSeed();
      seed.recipes[3]!.ingredients[0]!.ingredient = "nepostojeci-sastojak";
      await expect(seedDatabase(empty.db, seed)).rejects.toThrow(/UNKNOWN_INGREDIENT|nepostojeci/);
      expect(await empty.db.select().from(t.ingredient)).toEqual([]);
      expect(await empty.db.select().from(t.recipe)).toEqual([]);
    } finally {
      await empty.close();
    }
  }, 60_000);

  it("never overwrites a household's own recipe that has a seed slug", async () => {
    const empty = await openPglite();
    try {
      const own = await createHousehold(empty.db, { name: "Test" });
      const slug = loadSeed().recipes[0]!.slug;
      await empty.db.insert(t.recipe).values({
        slug,
        name: "Moj recept",
        prepMinutes: 5,
        baseServings: 1,
        main: "grain",
        source: "user",
        householdId: own,
      });
      await expect(seedDatabase(empty.db, loadSeed())).rejects.toThrow(slug);
      expect(await empty.db.select().from(t.recipe).where(isNull(t.recipe.householdId))).toEqual(
        [],
      );
    } finally {
      await empty.close();
    }
  }, 60_000);
});
