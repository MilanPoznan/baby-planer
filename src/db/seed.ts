import { isDeepStrictEqual } from "node:util";
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { buildCatalog } from "@/domain/derive";
import { MEAL_TYPES, STAGES } from "@/domain/enums";
import type { Ingredient, Recipe } from "@/domain/schemas";
import { formatIssue, validateCatalog, validateRecipes } from "@/domain/validate";
import type { Seed } from "@/seed/load";
import { loadSystemRecipes, toIngredient, toIngredientValues } from "./catalog";
import type { Db } from "./client";
import {
  ingredient,
  recipe,
  recipeIngredient,
  recipeMealType,
  recipeStage,
  recipeStep,
} from "./schema";

export interface SeedCounts {
  inserted: number;
  updated: number;
  unchanged: number;
}

export interface SeedReport {
  ingredients: SeedCounts;
  /** `archived`: system recipes no longer in data/seed (kept, because old plans point to them). */
  recipes: SeedCounts & { archived: number };
}

/** A seed recipe as the database stores it: no legacyId, meal types and stages in enum order. */
export function normalizeSeedRecipe(r: Recipe): Recipe {
  const copy: Recipe = {
    ...r,
    mealTypes: [...r.mealTypes].sort((a, b) => MEAL_TYPES.indexOf(a) - MEAL_TYPES.indexOf(b)),
    stages: [...r.stages].sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage)),
  };
  delete copy.legacyId;
  return copy;
}

/**
 * Writes the system catalog and recipes (data/seed) into the database.
 * Validates the whole set first and writes nothing if anything is wrong.
 * Idempotent: rows are matched by slug and only changed rows are written.
 */
export async function seedDatabase(db: Db, seed: Seed): Promise<SeedReport> {
  const catalog = buildCatalog(seed.ingredients);
  const issues = [...validateCatalog(seed.ingredients), ...validateRecipes(seed.recipes, catalog)];
  if (issues.length > 0) {
    throw new Error(`Seed is invalid, nothing was written:\n${issues.map(formatIssue).join("\n")}`);
  }
  return db.transaction(async (tx) => {
    await assertSlugsFree(tx, seed);
    const ingredients = await upsertIngredients(tx, seed.ingredients);
    const recipes = await upsertRecipes(tx, seed.recipes.map(normalizeSeedRecipe));
    return { ingredients, recipes };
  });
}

/** Slugs are global: a household's own ingredient or recipe must never be overwritten. */
async function assertSlugsFree(db: Db, seed: Seed) {
  const taken = [
    ...(await db
      .select({ slug: ingredient.slug })
      .from(ingredient)
      .where(
        and(
          isNotNull(ingredient.householdId),
          inArray(
            ingredient.slug,
            seed.ingredients.map((i) => i.slug),
          ),
        ),
      )),
    ...(await db
      .select({ slug: recipe.slug })
      .from(recipe)
      .where(
        and(
          isNotNull(recipe.householdId),
          inArray(
            recipe.slug,
            seed.recipes.map((r) => r.slug),
          ),
        ),
      )),
  ];
  if (taken.length > 0) {
    throw new Error(`Seed slugs already used by household data: ${taken.map((t) => t.slug)}`);
  }
}

async function upsertIngredients(db: Db, items: readonly Ingredient[]): Promise<SeedCounts> {
  const existing = new Map(
    (await db.select().from(ingredient).where(isNull(ingredient.householdId))).map((row) => [
      row.slug,
      row,
    ]),
  );
  const counts: SeedCounts = { inserted: 0, updated: 0, unchanged: 0 };
  const toInsert: (typeof ingredient.$inferInsert)[] = [];
  for (const item of items) {
    const row = existing.get(item.slug);
    if (!row) {
      toInsert.push(toIngredientValues(item));
      counts.inserted++;
    } else if (isDeepStrictEqual(toIngredient(row), item)) {
      counts.unchanged++;
    } else {
      await db.update(ingredient).set(toIngredientValues(item)).where(eq(ingredient.id, row.id));
      counts.updated++;
    }
  }
  if (toInsert.length > 0) await db.insert(ingredient).values(toInsert);
  return counts;
}

const recipeValues = (r: Recipe) => ({
  slug: r.slug,
  name: r.name,
  prepMinutes: r.prepMinutes,
  baseServings: r.baseServings,
  main: r.main,
  fingerFood: r.fingerFood,
  freezable: r.freezable,
  needsReview: r.needsReview,
  source: "system" as const,
  status: "active" as const,
  householdId: null,
});

async function upsertRecipes(db: Db, recipes: readonly Recipe[]): Promise<SeedReport["recipes"]> {
  const existing = new Map((await loadSystemRecipes(db)).map((r) => [r.recipe.slug, r]));
  const counts = { inserted: 0, updated: 0, unchanged: 0, archived: 0 };
  const toWrite: { id: string; recipe: Recipe }[] = [];
  const toInsert: Recipe[] = [];

  for (const r of recipes) {
    const current = existing.get(r.slug);
    if (!current) {
      toInsert.push(r);
    } else if (current.status === "active" && isDeepStrictEqual(current.recipe, r)) {
      counts.unchanged++;
    } else {
      await db.update(recipe).set(recipeValues(r)).where(eq(recipe.id, current.id));
      toWrite.push({ id: current.id, recipe: r });
      counts.updated++;
    }
  }
  if (toInsert.length > 0) {
    const inserted = await db
      .insert(recipe)
      .values(toInsert.map(recipeValues))
      .returning({ id: recipe.id, slug: recipe.slug });
    const idOf = new Map(inserted.map((row) => [row.slug, row.id]));
    toWrite.push(...toInsert.map((r) => ({ id: idOf.get(r.slug)!, recipe: r })));
    counts.inserted = toInsert.length;
  }
  if (toWrite.length > 0) await replaceRecipeChildren(db, toWrite);

  const inSeed = new Set(recipes.map((r) => r.slug));
  const stale = [...existing.values()]
    .filter((r) => r.status === "active" && !inSeed.has(r.recipe.slug))
    .map((r) => r.id);
  if (stale.length > 0) {
    await db.update(recipe).set({ status: "archived" }).where(inArray(recipe.id, stale));
  }
  counts.archived = stale.length;
  return counts;
}

/** Rewrites meal types, stages, ingredients and steps of the given recipes. */
async function replaceRecipeChildren(db: Db, items: readonly { id: string; recipe: Recipe }[]) {
  const ids = items.map((i) => i.id);
  const ingredientIds = new Map(
    (
      await db
        .select({ id: ingredient.id, slug: ingredient.slug })
        .from(ingredient)
        .where(isNull(ingredient.householdId))
    ).map((row) => [row.slug, row.id]),
  );
  const ingredientId = (slug: string) => {
    const id = ingredientIds.get(slug);
    if (!id) throw new Error(`Unknown system ingredient "${slug}"`);
    return id;
  };

  await db.delete(recipeMealType).where(inArray(recipeMealType.recipeId, ids));
  await db.delete(recipeStage).where(inArray(recipeStage.recipeId, ids));
  await db.delete(recipeIngredient).where(inArray(recipeIngredient.recipeId, ids));
  await db.delete(recipeStep).where(inArray(recipeStep.recipeId, ids));

  await db
    .insert(recipeMealType)
    .values(
      items.flatMap(({ id, recipe: r }) =>
        r.mealTypes.map((mealType) => ({ recipeId: id, mealType })),
      ),
    );
  await db.insert(recipeStage).values(
    items.flatMap(({ id, recipe: r }) =>
      r.stages.map((s) => ({
        recipeId: id,
        stage: s.stage,
        textureNote: s.textureNote ?? null,
        portionNote: s.portionNote ?? null,
      })),
    ),
  );
  await db.insert(recipeIngredient).values(
    items.flatMap(({ id, recipe: r }) =>
      r.ingredients.map((item, position) => ({
        recipeId: id,
        position,
        ingredientId: ingredientId(item.ingredient),
        amount: item.amount,
        unit: item.unit,
        note: item.note ?? null,
      })),
    ),
  );
  await db
    .insert(recipeStep)
    .values(
      items.flatMap(({ id, recipe: r }) =>
        r.steps.map((text, position) => ({ recipeId: id, position, text })),
      ),
    );
}
