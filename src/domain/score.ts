import type { PlannerContext, RecipeInfo } from "./context";
import { DAYS, WEEKDAY_COUNT, type Allergen, type Slot } from "./enums";
import { isSnackSlot } from "./rules";

/** Soft rules (BUSINESS_LOGIC §5, §7 tolerance). */
export const SCORE_RULES = [
  "main_variety",
  "main_overuse",
  "vegetable_each_meal",
  "distinct_vegetables",
  "distinct_fruits",
  "ingredient_overuse",
  "rice_limit",
  "finger_food_daily",
  "iron_weekly",
  "iron_daily",
  "red_meat_or_legume",
  "meat_weekly",
  "animal_source_daily",
  "iron_vitamin_c",
  "fish_target",
  "oily_fish",
  "calcium_daily",
  "quick_weekday",
  "prep_total",
  "tolerance",
  "preference",
] as const;
export type ScoreRule = (typeof SCORE_RULES)[number];

export interface ScoreLine {
  rule: ScoreRule;
  points: number;
  actual: number;
  /** Goal value; null for pure bonuses/penalties without a target. */
  target: number | null;
  /** Whether the goal is met; null for pure bonuses/penalties. */
  met: boolean | null;
}

export interface ScoreResult {
  total: number;
  lines: ScoreLine[];
}

export interface PlacedRecipe {
  day: number;
  slot: Slot;
  info: RecipeInfo;
}

const add = <K>(map: Map<K, number>, key: K) => map.set(key, (map.get(key) ?? 0) + 1);
const excessOver = (counts: Iterable<number>, max: number) => {
  let excess = 0;
  for (const c of counts) excess += Math.max(0, c - max);
  return excess;
};

/** Scores a (complete) plan. One pass collects the counts, then each rule becomes a line. */
export function scorePlan(placed: readonly PlacedRecipe[], ctx: PlannerContext): ScoreResult {
  const { config } = ctx;
  const w = config.weights;

  // ── Collect
  const mainCounts = new Map<string, number>();
  const lunchDinnerMains = new Set<string>();
  const vegetables = new Set<string>();
  const fruits = new Set<string>();
  const ingredientMeals = new Map<string, number>();
  const allergenMeals = new Map<Allergen, number>();
  const dayFinger = DAYS.map(() => false);
  const dayIron = DAYS.map(() => false);
  const dayAnimal = DAYS.map(() => false);
  const dayCalcium = DAYS.map(() => 0);
  const weekdayQuick = DAYS.map(() => false);
  let lunchDinner = 0;
  let lunchDinnerNoVegetable = 0;
  let redMeatOrLegume = 0;
  let riceMeals = 0;
  let ironMains = 0;
  let ironWithC = 0;
  let fishMeals = 0;
  let meatMeals = 0;
  let oilyFishMeals = 0;
  let prepTotal = 0;
  let preference = 0;

  for (const { day, slot, info } of placed) {
    const { recipe, facts } = info;
    if (!isSnackSlot(slot)) {
      add(mainCounts, recipe.main);
      if (facts.ironRich) ironMains++;
      if (recipe.main === "meat") meatMeals++;
      if (recipe.main === "fish") {
        fishMeals++;
        if (facts.omega3) oilyFishMeals++;
      }
      if (day < WEEKDAY_COUNT && (facts.quick || recipe.freezable)) weekdayQuick[day] = true;
    }
    if (slot === "lunch" || slot === "dinner") {
      lunchDinner++;
      lunchDinnerMains.add(recipe.main);
      if (!info.hasVegetable) lunchDinnerNoVegetable++;
      if (info.redMeatOrLegume) redMeatOrLegume++;
    }
    for (const v of info.vegetables) vegetables.add(v);
    for (const f of info.fruits) fruits.add(f);
    for (const i of info.trackedIngredients) add(ingredientMeals, i);
    for (const a of facts.allergens) add(allergenMeals, a);
    if (info.rice) riceMeals++;
    if (recipe.fingerFood) dayFinger[day] = true;
    if (facts.ironRich) dayIron[day] = true;
    if (info.animalSource) dayAnimal[day] = true;
    if (facts.calciumRich) dayCalcium[day] = (dayCalcium[day] as number) + 1;
    if (facts.ironRich && facts.vitaminC) ironWithC++;
    prepTotal += recipe.prepMinutes;
    preference += Math.log(info.weight);
  }

  // ── Score
  const lines: ScoreLine[] = [];
  // `+ 0` turns -0 (a penalty of 0) into 0, so a stored score (JSON has no -0) equals the original.
  const goal = (rule: ScoreRule, actual: number, target: number, met: boolean, points: number) =>
    lines.push({ rule, points: points + 0, actual, target, met });
  const bonus = (rule: ScoreRule, actual: number, points: number) =>
    lines.push({ rule, points: points + 0, actual, target: null, met: null });
  /** "At least `target`": penalty per missing unit, optional bonus when met. */
  const atLeast = (
    rule: ScoreRule,
    actual: number,
    target: number,
    perMissing: number,
    metBonus = 0,
  ) => {
    const missing = Math.max(0, target - actual);
    goal(rule, actual, target, missing === 0, missing === 0 ? metBonus : -perMissing * missing);
  };
  /** "No excess": `excess` units over the limit, penalty per unit. */
  const noExcess = (rule: ScoreRule, excess: number, perExcess: number) =>
    goal(rule, excess, 0, excess === 0, -perExcess * excess);
  const count = (flags: readonly boolean[]) => flags.filter(Boolean).length;

  // §5.1 variety
  atLeast(
    "main_variety",
    lunchDinnerMains.size,
    config.mainVarietyMin,
    w.mainVarietyPerMissing,
    w.mainVarietyBonus,
  );
  noExcess(
    "main_overuse",
    excessOver(mainCounts.values(), config.mainMaxPerWeek),
    w.mainOverusePerExcess,
  );
  atLeast(
    "vegetable_each_meal",
    lunchDinner - lunchDinnerNoVegetable,
    lunchDinner,
    w.vegetableMissingPerMeal,
  );
  atLeast(
    "distinct_vegetables",
    vegetables.size,
    config.distinctVegetablesMin,
    w.distinctVegetablesPerMissing,
  );
  atLeast("distinct_fruits", fruits.size, config.distinctFruitsMin, w.distinctFruitsPerMissing);
  noExcess(
    "ingredient_overuse",
    excessOver(ingredientMeals.values(), config.ingredientMaxMeals),
    w.ingredientOverusePerExcess,
  );
  const riceExcess = Math.max(0, riceMeals - config.riceMaxMeals);
  goal(
    "rice_limit",
    riceMeals,
    config.riceMaxMeals,
    riceExcess === 0,
    -w.ricePerExcess * riceExcess,
  );
  atLeast("finger_food_daily", count(dayFinger), DAYS.length, w.fingerFoodMissingPerDay);

  // §5.2 iron
  atLeast("iron_weekly", ironMains, config.ironRichWeeklyMin, w.ironWeeklyPerMissing);
  atLeast("iron_daily", count(dayIron), DAYS.length, w.ironDailyMissingPerDay);
  atLeast(
    "red_meat_or_legume",
    redMeatOrLegume,
    config.redMeatOrLegumeMin,
    w.redMeatOrLegumePerMissing,
  );
  bonus("iron_vitamin_c", ironWithC, w.ironVitaminCBonus * ironWithC);
  atLeast("meat_weekly", meatMeals, config.meatMealsPerWeekMin, w.meatPerMissing);
  atLeast("animal_source_daily", count(dayAnimal), DAYS.length, w.animalSourceMissingPerDay);

  // §5.3 fish
  const fishDiff = Math.abs(fishMeals - ctx.fishTarget);
  goal("fish_target", fishMeals, ctx.fishTarget, fishDiff === 0, -w.fishPerDifference * fishDiff);
  if (ctx.fishTarget > 0 && ctx.oilyFishAvailable) {
    atLeast("oily_fish", oilyFishMeals, 1, w.oilyFishMissing);
  }

  // §5.4 calcium (missing units are counted per day)
  const calciumMissing = dayCalcium.reduce(
    (sum, n) => sum + Math.max(0, config.calciumPerDayMin - n),
    0,
  );
  const calciumTarget = DAYS.length * config.calciumPerDayMin;
  goal(
    "calcium_daily",
    calciumTarget - calciumMissing,
    calciumTarget,
    calciumMissing === 0,
    -w.calciumPerMissing * calciumMissing,
  );

  // §5.5 practicality
  bonus("quick_weekday", count(weekdayQuick), w.quickWeekdayBonus * count(weekdayQuick));
  bonus("prep_total", prepTotal, -w.prepMinutePenalty * prepTotal);

  // §7 tolerance: introduced allergens should keep appearing
  let maintained = 0;
  for (const [allergen, n] of allergenMeals) {
    if (ctx.statusOf(allergen) === "introduced_ok" && n >= config.toleranceMinPerWeek) maintained++;
  }
  bonus("tolerance", maintained, w.toleranceBonus * maintained);

  // §8 feedback also counts in the score, so local improvement keeps loved meals
  // and does not bring back disliked ones.
  bonus("preference", preference, w.preference * preference);

  return { total: lines.reduce((sum, line) => sum + line.points, 0), lines };
}

/** Goals that were met in `before` but not in `after` (used by swap). */
export function worsenedGoals(before: ScoreResult, after: ScoreResult): ScoreRule[] {
  const metAfter = new Set(after.lines.filter((l) => l.met === true).map((l) => l.rule));
  return before.lines.filter((l) => l.met === true && !metAfter.has(l.rule)).map((l) => l.rule);
}

/** Goals whose `actual` must stay at or below the target (the rest are "at least", fish is exact). */
const AT_MOST_GOALS: readonly ScoreRule[] = ["main_overuse", "ingredient_overuse", "rice_limit"];

/** How a goal's `actual` is compared to its `target` (for showing goals to parents). */
export function goalComparison(rule: ScoreRule): "at_least" | "at_most" | "exactly" {
  if (rule === "fish_target") return "exactly";
  return AT_MOST_GOALS.includes(rule) ? "at_most" : "at_least";
}
