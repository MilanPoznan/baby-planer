import { z } from "zod";
import {
  ALLERGENS,
  INGREDIENT_CATEGORIES,
  INGREDIENT_STATUSES,
  IRON_SOURCES,
  MAINS,
  MEAL_TYPES,
  STAGES,
  UNITS,
} from "./enums";

/**
 * Shapes of catalog ingredients and recipes (seed JSON, later DB rows and forms).
 * Structural checks only; cross-entity rules live in validate.ts.
 * Objects are strict: unknown fields (a typo, or a hand-entered "allergens"
 * list on a recipe) are rejected instead of silently ignored.
 */

const slug = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "slug must be lowercase ASCII words joined by '-'");

const allergenList = z.array(z.enum(ALLERGENS));

export const ingredientSchema = z.strictObject({
  slug,
  nameSr: z.string().min(1),
  aliases: z.array(z.string().min(1)).default([]),
  category: z.enum(INGREDIENT_CATEGORIES),
  /** Required on purpose: an empty list must be an explicit "no allergens". */
  allergens: allergenList,
  /** "May contain traces" — informative only, never used as a hard constraint. */
  mayContain: allergenList.default([]),
  minAgeMonths: z.int().min(0).default(0),
  blocked: z.boolean().default(false),
  chokingHazard: z.boolean().default(false),
  ironSource: z.enum(IRON_SOURCES).nullable().default(null),
  vitaminC: z.boolean().default(false),
  calciumRich: z.boolean().default(false),
  omega3: z.boolean().default(false),
  /** Rice or rice product: counts toward the weekly rice limit (§5.1, needs review). */
  riceProduct: z.boolean().default(false),
  limitPerWeek: z.int().positive().nullable().default(null),
  /** Unit the shopping list sums in. `pinch` is never a default unit. */
  defaultUnit: z.enum(UNITS).exclude(["pinch"]),
  /** 1 <unit> = factor × defaultUnit, for units without a universal conversion. */
  unitFactors: z.partialRecord(z.enum(UNITS), z.number().positive()).default({}),
  status: z.enum(INGREDIENT_STATUSES).default("verified"),
  needsReview: z.boolean().default(true),
  note: z.string().min(1).optional(),
});
export type Ingredient = z.output<typeof ingredientSchema>;

export const recipeIngredientSchema = z.strictObject({
  ingredient: slug,
  amount: z.number().positive(),
  unit: z.enum(UNITS),
  note: z.string().min(1).optional(),
});
export type RecipeIngredient = z.output<typeof recipeIngredientSchema>;

export const recipeStageSchema = z.strictObject({
  stage: z.enum(STAGES),
  textureNote: z.string().min(1).optional(),
  portionNote: z.string().min(1).optional(),
});
export type RecipeStage = z.output<typeof recipeStageSchema>;

export const recipeSchema = z.strictObject({
  slug,
  name: z.string().min(1),
  mealTypes: z.array(z.enum(MEAL_TYPES)).min(1),
  stages: z.array(recipeStageSchema).min(1),
  prepMinutes: z.int().positive(),
  baseServings: z.int().positive(),
  main: z.enum(MAINS),
  fingerFood: z.boolean().default(false),
  freezable: z.boolean().default(false),
  needsReview: z.boolean().default(true),
  ingredients: z.array(recipeIngredientSchema),
  steps: z.array(z.string().min(1)),
  /** Id in prototype/recipes.mjs, kept for traceability. */
  legacyId: z.string().optional(),
});
export type Recipe = z.output<typeof recipeSchema>;
