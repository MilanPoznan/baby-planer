import type {
  Allergen,
  IngredientCategory,
  MealType,
  RecipeTag,
  Slot,
  StageKey,
  Unit,
} from "@/domain/enums";

/**
 * All user-facing UI strings live here (Serbian, Latin script).
 * Components must not hardcode copy; add a key here instead.
 */
export const sr = {
  app: {
    name: "Beba Planer",
    shortName: "Beba Planer",
    description: "Nedeljni plan obroka za bebu i automatska lista za kupovinu, za oba roditelja.",
  },
  home: {
    tagline: "Šta danas jede beba? Plan za celu nedelju, na oba telefona.",
    comingSoon: "Aplikacija je u izradi. Uskoro: nedeljni plan i lista za kupovinu.",
  },
  disclaimer: {
    short: "Aplikacija ne zamenjuje savet pedijatra. Alergeni i uzrasna pravila su opšte smernice.",
  },
  labels: {
    allergens: {
      egg: "jaja",
      milk: "mleko",
      gluten: "gluten",
      peanut: "kikiriki",
      tree_nut: "orašasti plodovi",
      sesame: "susam",
      fish: "riba",
      soy: "soja",
      shellfish: "školjke i rakovi",
    } satisfies Record<Allergen, string>,
    mealTypes: {
      breakfast: "Doručak",
      snack: "Užina",
      lunch: "Ručak",
      dinner: "Večera",
    } satisfies Record<MealType, string>,
    slots: {
      breakfast: "Doručak",
      snack_am: "Užina (prepodne)",
      lunch: "Ručak",
      snack_pm: "Užina (popodne)",
      dinner: "Večera",
    } satisfies Record<Slot, string>,
    stages: {
      under_12: "Do 12 meseci",
      "12_18": "12–18 meseci",
      "18_24": "18–24 meseca",
      "24_36": "24–36 meseci",
    } satisfies Record<StageKey, string>,
    units: {
      g: "g",
      ml: "ml",
      pcs: "kom",
      tbsp: "kašika",
      tsp: "kašičica",
      pinch: "prstohvat",
      slice: "kriška",
    } satisfies Record<Unit, string>,
    tags: {
      iron_rich: "gvožđe",
      omega3: "omega-3",
      calcium_rich: "kalcijum",
      quick: "brzo",
      finger_food: "jede rukom",
      freezable: "za zamrzivač",
    } satisfies Record<RecipeTag, string>,
    categories: {
      vegetable: "Povrće",
      fruit: "Voće",
      dairy: "Mlečni proizvodi",
      meat: "Meso",
      fish: "Riba",
      grain: "Žitarice",
      legume: "Mahunarke",
      egg: "Jaja",
      other: "Ostalo",
    } satisfies Record<IngredientCategory, string>,
  },
} as const;

export type Messages = typeof sr;
