import { DEFAULT_CONFIG, type DomainConfig } from "./config";
import { ALLERGENS, type Allergen, type RecipeTag } from "./enums";
import type { Ingredient, Recipe } from "./schemas";

/**
 * Facts computed from a recipe's ingredients. Allergens and the nutrition tags
 * are NEVER entered by hand (BUSINESS_LOGIC §2, §6): this is the only place
 * they come from.
 */
export interface RecipeFacts {
  allergens: Allergen[];
  /** Traces only (informative); excludes allergens already in `allergens`. */
  mayContain: Allergen[];
  ironRich: boolean;
  omega3: boolean;
  calciumRich: boolean;
  vitaminC: boolean;
  quick: boolean;
  chokingHazard: boolean;
  /** Highest `minAgeMonths` among the ingredients. */
  minAgeMonths: number;
  /** Slugs of blocked ingredients (must be empty for a valid recipe). */
  blockedIngredients: string[];
  tags: RecipeTag[];
}

export type Catalog = ReadonlyMap<string, Ingredient>;

export function buildCatalog(ingredients: readonly Ingredient[]): Catalog {
  return new Map(ingredients.map((ingredient) => [ingredient.slug, ingredient]));
}

function sortAllergens(set: ReadonlySet<Allergen>): Allergen[] {
  return ALLERGENS.filter((allergen) => set.has(allergen));
}

type RecipeForFacts = Pick<
  Recipe,
  "slug" | "ingredients" | "prepMinutes" | "fingerFood" | "freezable"
>;

/** Throws if the recipe references an ingredient missing from the catalog (validate first). */
export function deriveRecipeFacts(
  recipe: RecipeForFacts,
  catalog: Catalog,
  config: DomainConfig = DEFAULT_CONFIG,
): RecipeFacts {
  const ingredients = recipe.ingredients.map(({ ingredient: slug }) => {
    const ingredient = catalog.get(slug);
    if (!ingredient) throw new Error(`Recipe "${recipe.slug}" uses unknown ingredient "${slug}"`);
    return ingredient;
  });
  const distinct = [...new Map(ingredients.map((i) => [i.slug, i])).values()];

  const allergens = new Set(distinct.flatMap((i) => i.allergens));
  const mayContain = new Set(
    distinct.flatMap((i) => i.mayContain).filter((a) => !allergens.has(a)),
  );

  const strong = distinct.filter((i) => i.ironSource === "strong").length;
  const moderate = distinct.filter((i) => i.ironSource === "moderate").length;
  const ironRich = strong >= config.ironRich.minStrong || moderate >= config.ironRich.minModerate;

  const facts = {
    ironRich,
    omega3: distinct.some((i) => i.omega3),
    calciumRich: distinct.some((i) => i.calciumRich),
    quick: recipe.prepMinutes <= config.quickMaxPrepMinutes,
  };

  const tags: RecipeTag[] = [];
  if (facts.ironRich) tags.push("iron_rich");
  if (facts.omega3) tags.push("omega3");
  if (facts.calciumRich) tags.push("calcium_rich");
  if (facts.quick) tags.push("quick");
  if (recipe.fingerFood) tags.push("finger_food");
  if (recipe.freezable) tags.push("freezable");

  return {
    allergens: sortAllergens(allergens),
    mayContain: sortAllergens(mayContain),
    ...facts,
    vitaminC: distinct.some((i) => i.vitaminC),
    chokingHazard: distinct.some((i) => i.chokingHazard),
    minAgeMonths: Math.max(0, ...distinct.map((i) => i.minAgeMonths)),
    blockedIngredients: distinct.filter((i) => i.blocked).map((i) => i.slug),
    tags,
  };
}
