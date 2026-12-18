import { and, asc, eq, inArray, isNull, or, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { ingredientSchema, recipeSchema, type Ingredient, type Recipe } from "@/domain/schemas";
import type { Db } from "./client";
import {
  ingredient,
  recipe,
  recipeIngredient,
  recipeMealType,
  recipeStage,
  recipeStep,
  type RECIPE_STATUSES,
} from "./schema";

/** Catalog and recipes: DB rows ↔ domain shapes (src/domain/schemas.ts). */

export type IngredientRow = typeof ingredient.$inferSelect;
export type RecipeStatus = (typeof RECIPE_STATUSES)[number];

/** A recipe as the planner sees it, plus its database identity. */
export interface RecipeRecord {
  id: string;
  status: RecipeStatus;
  recipe: Recipe;
}

/** `{ key: value }` when the column has a value; nothing for NULL (domain optional fields). */
const optional = <K extends string, V>(key: K, value: V | null) =>
  (value === null ? {} : { [key]: value }) as Partial<Record<K, V>>;

/** System rows, plus the household's own when a household is given. */
const visibleTo = (column: AnyPgColumn, householdId: string | null) =>
  householdId === null ? isNull(column) : or(isNull(column), eq(column, householdId));

export function toIngredient(row: IngredientRow): Ingredient {
  // Parsing re-checks the domain invariants on everything that comes out of the database.
  return ingredientSchema.parse({
    slug: row.slug,
    nameSr: row.nameSr,
    aliases: row.aliases,
    category: row.category,
    allergens: row.allergens,
    mayContain: row.mayContain,
    minAgeMonths: row.minAgeMonths,
    blocked: row.blocked,
    chokingHazard: row.chokingHazard,
    ironSource: row.ironSource,
    vitaminC: row.vitaminC,
    calciumRich: row.calciumRich,
    omega3: row.omega3,
    riceProduct: row.riceProduct,
    limitPerWeek: row.limitPerWeek,
    defaultUnit: row.defaultUnit,
    unitFactors: row.unitFactors,
    status: row.status,
    needsReview: row.needsReview,
    ...optional("note", row.note),
  });
}

export function toIngredientValues(i: Ingredient): typeof ingredient.$inferInsert {
  return {
    slug: i.slug,
    nameSr: i.nameSr,
    aliases: i.aliases,
    category: i.category,
    allergens: i.allergens,
    mayContain: i.mayContain,
    minAgeMonths: i.minAgeMonths,
    blocked: i.blocked,
    chokingHazard: i.chokingHazard,
    ironSource: i.ironSource,
    vitaminC: i.vitaminC,
    calciumRich: i.calciumRich,
    omega3: i.omega3,
    riceProduct: i.riceProduct,
    limitPerWeek: i.limitPerWeek,
    defaultUnit: i.defaultUnit,
    unitFactors: i.unitFactors,
    status: i.status,
    needsReview: i.needsReview,
    note: i.note ?? null,
  };
}

/** Ingredients visible to a household (system + its own), ordered by slug. */
export async function loadIngredients(db: Db, householdId: string | null): Promise<Ingredient[]> {
  const rows = await db
    .select()
    .from(ingredient)
    .where(visibleTo(ingredient.householdId, householdId))
    .orderBy(asc(ingredient.slug));
  return rows.map(toIngredient);
}

function groupBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) groups.set(key(row), [...(groups.get(key(row)) ?? []), row]);
  return groups;
}

/** Loads recipes with their children, ordered by slug. */
async function loadRecipeRecords(db: Db, where: SQL | undefined): Promise<RecipeRecord[]> {
  const rows = await db.select().from(recipe).where(where).orderBy(asc(recipe.slug));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  // Enum columns sort in declaration order (breakfast … dinner, under_12 … 24_36).
  const mealTypes = await db
    .select()
    .from(recipeMealType)
    .where(inArray(recipeMealType.recipeId, ids))
    .orderBy(asc(recipeMealType.mealType));
  const stages = await db
    .select()
    .from(recipeStage)
    .where(inArray(recipeStage.recipeId, ids))
    .orderBy(asc(recipeStage.stage));
  const ingredients = await db
    .select({
      recipeId: recipeIngredient.recipeId,
      slug: ingredient.slug,
      amount: recipeIngredient.amount,
      unit: recipeIngredient.unit,
      note: recipeIngredient.note,
    })
    .from(recipeIngredient)
    .innerJoin(ingredient, eq(ingredient.id, recipeIngredient.ingredientId))
    .where(inArray(recipeIngredient.recipeId, ids))
    .orderBy(asc(recipeIngredient.position));
  const steps = await db
    .select()
    .from(recipeStep)
    .where(inArray(recipeStep.recipeId, ids))
    .orderBy(asc(recipeStep.position));

  const mealTypesOf = groupBy(mealTypes, (r) => r.recipeId);
  const stagesOf = groupBy(stages, (r) => r.recipeId);
  const ingredientsOf = groupBy(ingredients, (r) => r.recipeId);
  const stepsOf = groupBy(steps, (r) => r.recipeId);

  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    recipe: recipeSchema.parse({
      slug: row.slug,
      name: row.name,
      mealTypes: (mealTypesOf.get(row.id) ?? []).map((m) => m.mealType),
      stages: (stagesOf.get(row.id) ?? []).map((s) => ({
        stage: s.stage,
        ...optional("textureNote", s.textureNote),
        ...optional("portionNote", s.portionNote),
      })),
      prepMinutes: row.prepMinutes,
      baseServings: row.baseServings,
      main: row.main,
      fingerFood: row.fingerFood,
      freezable: row.freezable,
      needsReview: row.needsReview,
      ingredients: (ingredientsOf.get(row.id) ?? []).map((i) => ({
        ingredient: i.slug,
        amount: i.amount,
        unit: i.unit,
        ...optional("note", i.note),
      })),
      steps: (stepsOf.get(row.id) ?? []).map((s) => s.text),
    }),
  }));
}

/** Recipes the planner may use for a household: active, not deleted, system or its own. */
export function loadPlannableRecipes(db: Db, householdId: string): Promise<RecipeRecord[]> {
  return loadRecipeRecords(
    db,
    and(
      eq(recipe.status, "active"),
      isNull(recipe.deletedAt),
      visibleTo(recipe.householdId, householdId),
    ),
  );
}

/** Recipes by id in any status (an existing plan may point to a recipe archived since). */
export function loadRecipesByIds(db: Db, ids: readonly string[]): Promise<RecipeRecord[]> {
  return ids.length === 0
    ? Promise.resolve([])
    : loadRecipeRecords(db, inArray(recipe.id, [...ids]));
}

/** All system recipes in any status (used by the seed). */
export function loadSystemRecipes(db: Db): Promise<RecipeRecord[]> {
  return loadRecipeRecords(db, isNull(recipe.householdId));
}

/** One recipe by slug in any status, or null when it doesn't exist or isn't visible to the user. */
export async function loadRecipeBySlug(db: Db, slug: string): Promise<RecipeRecord | null> {
  const [record] = await loadRecipeRecords(db, eq(recipe.slug, slug));
  return record ?? null;
}

/** Catalog entries by slug (the ingredients of a few recipes), ordered by slug. */
export async function loadIngredientsBySlugs(
  db: Db,
  slugs: readonly string[],
): Promise<Ingredient[]> {
  if (slugs.length === 0) return [];
  const rows = await db
    .select()
    .from(ingredient)
    .where(inArray(ingredient.slug, [...new Set(slugs)]))
    .orderBy(asc(ingredient.slug));
  return rows.map(toIngredient);
}
