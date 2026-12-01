import type { Catalog } from "./derive";
import type { Allergen, IngredientCategory } from "./enums";
import type { Ingredient, Recipe } from "./schemas";
import { STAGE_CONFIGS } from "./stages";
import { isUsableUnit } from "./units";

/**
 * Cross-entity rules for the catalog and recipes (BUSINESS_LOGIC §6, §10, §11, §14).
 * Issues carry a code plus identifiers; user-facing wording belongs to the UI.
 */
export type IssueCode =
  | "DUPLICATE_INGREDIENT_SLUG"
  | "NAME_COLLISION"
  | "CATEGORY_ALLERGEN_MISSING"
  | "MAY_CONTAIN_OVERLAPS_ALLERGENS"
  | "FACTOR_FOR_DEFAULT_UNIT"
  | "DUPLICATE_RECIPE_SLUG"
  | "UNKNOWN_INGREDIENT"
  | "BLOCKED_INGREDIENT"
  | "INGREDIENT_TOO_YOUNG_FOR_STAGE"
  | "UNIT_NOT_CONVERTIBLE"
  | "DUPLICATE_RECIPE_INGREDIENT"
  | "TOO_FEW_INGREDIENTS"
  | "TOO_FEW_STEPS"
  | "DUPLICATE_MEAL_TYPE"
  | "DUPLICATE_STAGE";

export interface ValidationIssue {
  code: IssueCode;
  recipe?: string;
  ingredient?: string;
  detail?: string;
}

export const RECIPE_MIN_INGREDIENTS = 2;
export const RECIPE_MIN_STEPS = 1;

/** Categories that imply an allergen: a dairy product without `milk` is a catalog error. */
const CATEGORY_ALLERGEN: Partial<Record<IngredientCategory, Allergen>> = {
  dairy: "milk",
  egg: "egg",
  fish: "fish",
};

const normalizeName = (name: string) => name.trim().toLocaleLowerCase("sr-Latn");

function duplicates<T>(items: readonly T[]): T[] {
  const seen = new Set<T>();
  const dup = new Set<T>();
  for (const item of items) (seen.has(item) ? dup : seen).add(item);
  return [...dup];
}

export function validateCatalog(ingredients: readonly Ingredient[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const slug of duplicates(ingredients.map((i) => i.slug))) {
    issues.push({ code: "DUPLICATE_INGREDIENT_SLUG", ingredient: slug });
  }

  // Variants of the same food must be one ingredient (§10): a name or alias may
  // point to only one catalog entry.
  const owner = new Map<string, string>();
  for (const ingredient of ingredients) {
    for (const name of new Set([ingredient.nameSr, ...ingredient.aliases].map(normalizeName))) {
      const other = owner.get(name);
      if (other !== undefined && other !== ingredient.slug) {
        issues.push({
          code: "NAME_COLLISION",
          ingredient: ingredient.slug,
          detail: `"${name}" also names ${other}`,
        });
      } else {
        owner.set(name, ingredient.slug);
      }
    }
  }

  for (const ingredient of ingredients) {
    const implied = CATEGORY_ALLERGEN[ingredient.category];
    if (implied && !ingredient.allergens.includes(implied)) {
      issues.push({
        code: "CATEGORY_ALLERGEN_MISSING",
        ingredient: ingredient.slug,
        detail: implied,
      });
    }
    for (const allergen of ingredient.mayContain.filter((a) => ingredient.allergens.includes(a))) {
      issues.push({
        code: "MAY_CONTAIN_OVERLAPS_ALLERGENS",
        ingredient: ingredient.slug,
        detail: allergen,
      });
    }
    if (ingredient.unitFactors[ingredient.defaultUnit] !== undefined) {
      issues.push({ code: "FACTOR_FOR_DEFAULT_UNIT", ingredient: ingredient.slug });
    }
  }

  return issues;
}

export function validateRecipes(recipes: readonly Recipe[], catalog: Catalog): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const slug of duplicates(recipes.map((r) => r.slug))) {
    issues.push({ code: "DUPLICATE_RECIPE_SLUG", recipe: slug });
  }

  for (const recipe of recipes) {
    const at = { recipe: recipe.slug };

    if (recipe.ingredients.length < RECIPE_MIN_INGREDIENTS) {
      issues.push({ code: "TOO_FEW_INGREDIENTS", ...at });
    }
    if (recipe.steps.length < RECIPE_MIN_STEPS) issues.push({ code: "TOO_FEW_STEPS", ...at });
    if (duplicates(recipe.mealTypes).length > 0)
      issues.push({ code: "DUPLICATE_MEAL_TYPE", ...at });
    if (duplicates(recipe.stages.map((s) => s.stage)).length > 0) {
      issues.push({ code: "DUPLICATE_STAGE", ...at });
    }
    for (const slug of duplicates(recipe.ingredients.map((i) => i.ingredient))) {
      issues.push({ code: "DUPLICATE_RECIPE_INGREDIENT", ...at, ingredient: slug });
    }

    for (const { ingredient: slug, unit } of recipe.ingredients) {
      const ingredient = catalog.get(slug);
      if (!ingredient) {
        issues.push({ code: "UNKNOWN_INGREDIENT", ...at, ingredient: slug });
        continue;
      }
      if (ingredient.blocked) issues.push({ code: "BLOCKED_INGREDIENT", ...at, ingredient: slug });
      for (const { stage } of recipe.stages) {
        if (ingredient.minAgeMonths > STAGE_CONFIGS[stage].minMonths) {
          issues.push({
            code: "INGREDIENT_TOO_YOUNG_FOR_STAGE",
            ...at,
            ingredient: slug,
            detail: `${stage} starts at ${STAGE_CONFIGS[stage].minMonths} months, ingredient needs ${ingredient.minAgeMonths}`,
          });
        }
      }
      if (!isUsableUnit(unit, ingredient)) {
        issues.push({ code: "UNIT_NOT_CONVERTIBLE", ...at, ingredient: slug, detail: unit });
      }
    }
  }

  return issues;
}

export function formatIssue(issue: ValidationIssue): string {
  const where = [
    issue.recipe && `recipe ${issue.recipe}`,
    issue.ingredient && `ingredient ${issue.ingredient}`,
  ]
    .filter(Boolean)
    .join(", ");
  return `${issue.code}${where ? ` (${where})` : ""}${issue.detail ? `: ${issue.detail}` : ""}`;
}
