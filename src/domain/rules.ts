import type { PlannerContext, RecipeInfo } from "./context";
import { addDays, daysBetween } from "./dates";
import { SLOT_MEAL_TYPE, WEEKDAY_COUNT, type Allergen, type Slot } from "./enums";

/**
 * Hard constraints (BUSINESS_LOGIC §3, §7, §8 cooldown), in the order they are
 * checked. The first rule a recipe breaks is used to explain empty slots.
 */
export const RULES = [
  // slot-independent ("safety"), precomputed per recipe
  "stage",
  "allergen",
  "excluded_ingredient",
  "age",
  "blocked",
  "new_allergen_paused",
  "new_allergen_multiple",
  // depend on the slot and day
  "meal_type",
  "new_allergen_slot",
  "prep_time",
  "refused_cooldown",
  // depend on the rest of the plan
  "same_day",
  "repeat",
  "weekly_limit",
  "same_main_consecutive",
  "lunch_dinner_same_main",
  "new_allergen_gap",
] as const;
export type Rule = (typeof RULES)[number];

export const isSnackSlot = (slot: Slot) => SLOT_MEAL_TYPE[slot] === "snack";

const slotKey = (day: number, slot: Slot) => `${day}:${slot}`;

/** The plan being built: which recipe sits where, plus counters for the rules. */
export class PlanState {
  private readonly slots = new Map<string, RecipeInfo>();
  private readonly recipeDays = new Map<string, number[]>();
  private readonly ingredientUses = new Map<string, number>();
  private readonly newAllergenDays = new Map<Allergen, number[]>();

  get(day: number, slot: Slot): RecipeInfo | undefined {
    return this.slots.get(slotKey(day, slot));
  }

  place(day: number, slot: Slot, info: RecipeInfo): void {
    this.slots.set(slotKey(day, slot), info);
    const slug = info.recipe.slug;
    this.recipeDays.set(slug, [...(this.recipeDays.get(slug) ?? []), day]);
    for (const { slug: ingredient } of info.limitedIngredients) {
      this.ingredientUses.set(ingredient, (this.ingredientUses.get(ingredient) ?? 0) + 1);
    }
    for (const allergen of info.newAllergens) {
      this.newAllergenDays.set(allergen, [...(this.newAllergenDays.get(allergen) ?? []), day]);
    }
  }

  daysUsed(recipe: string): readonly number[] {
    return this.recipeDays.get(recipe) ?? [];
  }

  ingredientCount(ingredient: string): number {
    return this.ingredientUses.get(ingredient) ?? 0;
  }

  /** First day each new (unknown-status) allergen appears in the plan. */
  newAllergenFirstDays(): Map<Allergen, number> {
    return new Map(
      [...this.newAllergenDays].map(([allergen, days]) => [allergen, Math.min(...days)]),
    );
  }
}

/** Rules that depend only on the recipe and the slot/day. */
export function slotViolation(
  info: RecipeInfo,
  day: number,
  slot: Slot,
  ctx: PlannerContext,
): Rule | null {
  if (info.safety) return info.safety;
  if (!info.recipe.mealTypes.includes(SLOT_MEAL_TYPE[slot])) return "meal_type";
  if (info.newAllergens.length > 0 && !ctx.config.newAllergenSlots.includes(slot)) {
    return "new_allergen_slot";
  }
  if (day < WEEKDAY_COUNT) {
    const limit = isSnackSlot(slot)
      ? ctx.stage.snackWeekdayMaxPrepMinutes
      : ctx.stage.weekdayMaxPrepMinutes;
    if (info.recipe.prepMinutes > limit) return "prep_time";
  }
  if (
    info.refusedOn &&
    daysBetween(info.refusedOn, addDays(ctx.input.weekStart, day)) <
      ctx.config.feedback.refusedCooldownDays
  ) {
    return "refused_cooldown";
  }
  return null;
}

/** Rules that depend on what is already in the plan. */
export function planViolation(
  info: RecipeInfo,
  day: number,
  slot: Slot,
  state: PlanState,
  ctx: PlannerContext,
): Rule | null {
  const used = state.daysUsed(info.recipe.slug);
  if (used.includes(day)) return "same_day";
  const maxUses = isSnackSlot(slot)
    ? ctx.stage.snackRepeatMax
    : ctx.config.allowLovedTwicePerWeek && info.lovedRecently
      ? 2
      : 1;
  if (used.length >= maxUses) return "repeat";

  if (info.limitedIngredients.some(({ slug, limit }) => state.ingredientCount(slug) + 1 > limit)) {
    return "weekly_limit";
  }

  if (!isSnackSlot(slot)) {
    for (const neighbor of [day - 1, day + 1]) {
      if (state.get(neighbor, slot)?.recipe.main === info.recipe.main)
        return "same_main_consecutive";
    }
  }
  if (slot === "lunch" || slot === "dinner") {
    const other = state.get(day, slot === "lunch" ? "dinner" : "lunch");
    if (other?.recipe.main === info.recipe.main) return "lunch_dinner_same_main";
  }

  if (info.newAllergens.length > 0 && !newAllergenGapOk(info, day, state, ctx)) {
    return "new_allergen_gap";
  }
  return null;
}

/** §7: first appearances of different new allergens are >= gap days apart (also vs. the log). */
function newAllergenGapOk(
  info: RecipeInfo,
  day: number,
  state: PlanState,
  ctx: PlannerContext,
): boolean {
  const firsts = state.newAllergenFirstDays();
  for (const allergen of info.newAllergens) {
    firsts.set(allergen, Math.min(firsts.get(allergen) ?? day, day));
  }
  const days = [...firsts.values()].sort((a, b) => a - b);
  const gap = ctx.config.newAllergenGapDays;
  for (let i = 1; i < days.length; i++) {
    if ((days[i] as number) - (days[i - 1] as number) < gap) return false;
  }
  const offset = ctx.lastIntroductionOffset;
  return offset === null || (days[0] as number) + offset >= gap;
}

export function violation(
  info: RecipeInfo,
  day: number,
  slot: Slot,
  state: PlanState,
  ctx: PlannerContext,
): Rule | null {
  return slotViolation(info, day, slot, ctx) ?? planViolation(info, day, slot, state, ctx);
}

export interface SlotDiagnosis {
  day: number;
  slot: Slot;
  /** Recipes of the slot's meal type that were considered. */
  considered: number;
  /** How many of them each rule excluded (first broken rule per recipe). */
  excludedBy: Partial<Record<Rule, number>>;
}

/** Explains why a slot has no candidate (for NOT_ENOUGH_RECIPES / NO_ALTERNATIVE). */
export function diagnoseSlot(
  day: number,
  slot: Slot,
  state: PlanState,
  ctx: PlannerContext,
  skipRecipe?: string,
): SlotDiagnosis {
  const sameType = ctx.infos.filter(
    (i) => i.recipe.mealTypes.includes(SLOT_MEAL_TYPE[slot]) && i.recipe.slug !== skipRecipe,
  );
  const excludedBy: Partial<Record<Rule, number>> = {};
  for (const info of sameType) {
    const rule = violation(info, day, slot, state, ctx);
    if (rule) excludedBy[rule] = (excludedBy[rule] ?? 0) + 1;
  }
  return { day, slot, considered: sameType.length, excludedBy };
}
