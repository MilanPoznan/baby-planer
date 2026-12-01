import { ingredientSchema, recipeSchema, type Ingredient, type Recipe } from "../schemas";

type IngredientInput = Partial<Omit<Ingredient, "slug">> & Pick<Ingredient, "slug">;

/** Builds a catalog ingredient through the real schema (so defaults apply). */
export function ingredient(input: IngredientInput): Ingredient {
  return ingredientSchema.parse({
    nameSr: input.slug,
    category: "other",
    allergens: [],
    defaultUnit: "g",
    ...input,
  });
}

type RecipeInput = Partial<Omit<Recipe, "slug">> & Pick<Recipe, "slug">;

export function recipe(input: RecipeInput): Recipe {
  return recipeSchema.parse({
    name: input.slug,
    mealTypes: ["breakfast"],
    stages: [{ stage: "12_18" }],
    prepMinutes: 10,
    baseServings: 1,
    main: "grain",
    ingredients: [],
    steps: ["Step."],
    ...input,
  });
}

/** A small realistic catalog for unit tests. */
export const FIXTURE_INGREDIENTS: Ingredient[] = [
  ingredient({ slug: "banana", category: "fruit", defaultUnit: "pcs" }),
  ingredient({
    slug: "ovsene-pahuljice",
    category: "grain",
    allergens: ["gluten"],
    ironSource: "moderate",
  }),
  ingredient({
    slug: "jaja",
    category: "egg",
    allergens: ["egg"],
    defaultUnit: "pcs",
    ironSource: "moderate",
  }),
  ingredient({
    slug: "jogurt",
    category: "dairy",
    allergens: ["milk"],
    calciumRich: true,
    aliases: ["grčki jogurt"],
  }),
  ingredient({ slug: "junetina", category: "meat", ironSource: "strong" }),
  ingredient({ slug: "spanac", category: "vegetable", ironSource: "moderate" }),
  ingredient({ slug: "losos", category: "fish", allergens: ["fish"], omega3: true }),
  ingredient({ slug: "paprika", category: "vegetable", defaultUnit: "pcs", vitaminC: true }),
  ingredient({ slug: "jabuka", category: "fruit", defaultUnit: "pcs", chokingHazard: true }),
  ingredient({ slug: "testenina", category: "grain", allergens: ["gluten"], mayContain: ["egg"] }),
  ingredient({ slug: "ulje", defaultUnit: "ml" }),
  ingredient({ slug: "cimet" }),
  ingredient({ slug: "med", minAgeMonths: 12 }),
  ingredient({ slug: "so", blocked: true }),
];
