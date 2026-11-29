import { z } from "zod";
import ingredientsJson from "../../data/seed/ingredients.json";
import breakfastJson from "../../data/seed/recipes/12_18/breakfast.json";
import dinnerJson from "../../data/seed/recipes/12_18/dinner.json";
import lunchJson from "../../data/seed/recipes/12_18/lunch.json";
import snackJson from "../../data/seed/recipes/12_18/snack.json";
import { ingredientSchema, recipeSchema, type Ingredient, type Recipe } from "@/domain/schemas";

export interface Seed {
  ingredients: Ingredient[];
  recipes: Recipe[];
}

/** Parses the system seed (data/seed). Throws with a readable Zod error if a file is malformed. */
export function loadSeed(): Seed {
  return {
    ingredients: z.array(ingredientSchema).parse(ingredientsJson),
    recipes: z
      .array(recipeSchema)
      .parse([...breakfastJson, ...lunchJson, ...dinnerJson, ...snackJson]),
  };
}
