/**
 * Closed value lists used across the domain. Keys are English; Serbian display
 * labels live in the UI layer (src/i18n). Order matters: it is the canonical
 * display/sort order (e.g. derived allergen lists follow ALLERGENS order).
 */

export const ALLERGENS = [
  "egg",
  "milk",
  "gluten",
  "peanut",
  "tree_nut",
  "sesame",
  "fish",
  "soy",
  "shellfish",
] as const;
export type Allergen = (typeof ALLERGENS)[number];

/** Recipe meal types. A `snack` recipe can fill both `snack_am` and `snack_pm`. */
export const MEAL_TYPES = ["breakfast", "snack", "lunch", "dinner"] as const;
export type MealType = (typeof MEAL_TYPES)[number];

/** Daily plan slots, in the order they happen during the day. */
export const SLOTS = ["breakfast", "snack_am", "lunch", "snack_pm", "dinner"] as const;
export type Slot = (typeof SLOTS)[number];

export const SLOT_MEAL_TYPE: Readonly<Record<Slot, MealType>> = {
  breakfast: "breakfast",
  snack_am: "snack",
  lunch: "lunch",
  snack_pm: "snack",
  dinner: "dinner",
};

export const STAGES = ["under_12", "12_18", "18_24", "24_36"] as const;
export type StageKey = (typeof STAGES)[number];

/** Main base of a recipe (used for variety rules). */
export const MAINS = [
  "egg",
  "dairy",
  "grain",
  "meat",
  "fish",
  "legume",
  "vegetable",
  "fruit",
] as const;
export type Main = (typeof MAINS)[number];

/** Catalog category; also the grouping of the shopping list. */
export const INGREDIENT_CATEGORIES = [
  "vegetable",
  "fruit",
  "dairy",
  "meat",
  "fish",
  "grain",
  "legume",
  "egg",
  "other",
] as const;
export type IngredientCategory = (typeof INGREDIENT_CATEGORIES)[number];

export const UNITS = ["g", "ml", "pcs", "tbsp", "tsp", "pinch", "slice"] as const;
export type Unit = (typeof UNITS)[number];

export const IRON_SOURCES = ["strong", "moderate"] as const;
export type IronSource = (typeof IRON_SOURCES)[number];

/**
 * Recipe tags. `iron_rich`, `omega3`, `calcium_rich` and `quick` are always
 * derived from ingredients/prep time; `finger_food` and `freezable` are chosen
 * by the recipe author. (`high_fiber` from BUSINESS_LOGIC §2 is deferred until
 * its rule is defined.)
 */
export const RECIPE_TAGS = [
  "iron_rich",
  "omega3",
  "calcium_rich",
  "quick",
  "finger_food",
  "freezable",
] as const;
export type RecipeTag = (typeof RECIPE_TAGS)[number];

export const INGREDIENT_STATUSES = ["verified", "unverified"] as const;
export type IngredientStatus = (typeof INGREDIENT_STATUSES)[number];
