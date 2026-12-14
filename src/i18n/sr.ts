import type {
  Allergen,
  IngredientCategory,
  MealType,
  RecipeTag,
  Slot,
  StageKey,
  Unit,
} from "@/domain/enums";
import type { Rule } from "@/domain/rules";
import type { ScoreRule } from "@/domain/score";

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
    toTaste: "po ukusu",
    days: ["Ponedeljak", "Utorak", "Sreda", "Četvrtak", "Petak", "Subota", "Nedelja"],
  },
  planner: {
    /** Why a recipe cannot go into a slot (hard rules). */
    rules: {
      stage: "nije za ovaj uzrast",
      allergen: "sadrži alergen koji se izbegava",
      excluded_ingredient: "sadrži isključenu namirnicu",
      age: "sadrži namirnicu koja nije za ovaj uzrast",
      blocked: "sadrži zabranjenu namirnicu",
      new_allergen_paused: "uvođenje novih alergena je pauzirano",
      new_allergen_multiple: "uvodi više novih alergena odjednom",
      meal_type: "nije za ovaj obrok",
      new_allergen_slot: "nov alergen ne ide na večeru ni popodnevnu užinu",
      prep_time: "predugo se sprema za radni dan",
      refused_cooldown: "beba ga je nedavno odbila (pauza 14 dana)",
      same_day: "već je u planu tog dana",
      repeat: "već je u planu ove nedelje",
      weekly_limit: "nedeljni limit namirnice je potrošen",
      same_main_consecutive: "ista glavna namirnica kao dan pre ili posle",
      lunch_dinner_same_main: "ista glavna namirnica kao drugi glavni obrok tog dana",
      new_allergen_gap: "prerano posle drugog novog alergena",
    } satisfies Record<Rule, string>,
    /** Weekly goals and bonuses (soft rules). */
    goals: {
      main_variety: "Vrsta glavnih namirnica u ručku i večeri",
      main_overuse: "Višak iste glavne namirnice (preko 6×)",
      vegetable_each_meal: "Ručkova i večera sa povrćem",
      distinct_vegetables: "Različitih vrsta povrća",
      distinct_fruits: "Različitih vrsta voća",
      ingredient_overuse: "Višak istog sastojka (preko 8 obroka)",
      rice_limit: "Obroka sa pirinčem",
      finger_food_daily: "Dana sa hranom koju jede rukom",
      iron_weekly: "Glavnih obroka bogatih gvožđem",
      iron_daily: "Dana sa bar jednim obrokom bogatim gvožđem",
      red_meat_or_legume: "Ručkova/večera sa crvenim mesom ili mahunarkama",
      meat_weekly: "Obroka sa mesom",
      animal_source_daily: "Dana sa mesom, ribom ili jajetom",
      iron_vitamin_c: "Gvožđe uz vitamin C u istom obroku",
      fish_target: "Ribljih obroka",
      oily_fish: "Obroka sa masnom ribom",
      calcium_daily: "Obroka bogatih kalcijumom (2 dnevno)",
      quick_weekday: "Radnih dana sa brzim ili zamrznutim obrokom",
      prep_total: "Ukupno minuta pripreme",
      tolerance: "Uvedenih alergena koji se ponavljaju bar 2×",
      preference: "Jela prema ocenama (voli / ne voli)",
    } satisfies Record<ScoreRule, string>,
    errors: {
      INVALID_WEEK_START: "Plan mora da počne ponedeljkom.",
      STAGE_NOT_SUPPORTED: "Plan za ovaj uzrast još ne postoji.",
      NOT_ENOUGH_RECIPES:
        "Nema dovoljno recepata koji poštuju sva pravila. Planer ne popušta pravila da bi popunio prazno mesto.",
      NO_ALTERNATIVE: "Nema zamene koja poštuje sva pravila.",
    },
    warnings: {
      LOCKED_UNSAFE_REPLACED:
        "Zaključani obrok je zamenjen jer više ne poštuje bezbednosna pravila",
    },
  },
} as const;

export type Messages = typeof sr;
