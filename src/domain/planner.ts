import {
  prepareContext,
  type PlanItem,
  type PlannerContext,
  type PlannerInput,
  type RecipeInfo,
} from "./context";
import { dayOfWeek } from "./dates";
import { ALLERGENS, DAYS, type Allergen, type Slot, type StageKey } from "./enums";
import { mulberry32, weightedIndex, type Rng } from "./random";
import {
  PlanState,
  diagnoseSlot,
  planViolation,
  slotViolation,
  violation,
  type Rule,
  type SlotDiagnosis,
} from "./rules";
import {
  scorePlan,
  worsenedGoals,
  type PlacedRecipe,
  type ScoreResult,
  type ScoreRule,
} from "./score";

export type PlannerError =
  | { code: "INVALID_WEEK_START"; weekStart: string }
  | { code: "STAGE_NOT_SUPPORTED"; stage: StageKey }
  | { code: "NOT_ENOUGH_RECIPES"; slots: SlotDiagnosis[] };

export type PlanWarning = {
  code: "LOCKED_UNSAFE_REPLACED";
  day: number;
  slot: Slot;
  recipe: string;
  rule: Rule;
};

export type GenerateResult =
  | {
      ok: true;
      items: PlanItem[];
      score: ScoreResult;
      /** Index of the winning attempt (0-based). */
      attempt: number;
      warnings: PlanWarning[];
    }
  | { ok: false; error: PlannerError; warnings: PlanWarning[] };

/** Fill order (§4): the most constrained slots first. */
const FILL_SLOTS: readonly Slot[] = ["lunch", "dinner", "breakfast", "snack_am", "snack_pm"];

function fillOrders(slots: readonly Slot[]): [number, Slot][][] {
  const ordered = FILL_SLOTS.filter((s) => slots.includes(s));
  const slotMajor = ordered.flatMap((slot) => DAYS.map((day): [number, Slot] => [day, slot]));
  const dayMajor = DAYS.flatMap((day) => ordered.map((slot): [number, Slot] => [day, slot]));
  return [slotMajor, dayMajor];
}

/** Called only on complete plans: every (day, slot) is filled. */
function toPlaced(state: PlanState, slots: readonly Slot[]): PlacedRecipe[] {
  return DAYS.flatMap((day) =>
    slots.map((slot) => ({ day, slot, info: state.get(day, slot) as RecipeInfo })),
  );
}

function infoOf(ctx: PlannerContext, slug: string): RecipeInfo {
  const info = ctx.bySlug.get(slug);
  if (!info) throw new Error(`Unknown recipe "${slug}" in plan`);
  return info;
}

/**
 * Generates a weekly plan (§4). Never breaks a hard constraint: when the rules
 * leave a slot empty it returns NOT_ENOUGH_RECIPES with an explanation.
 */
export function generatePlan(input: PlannerInput): GenerateResult {
  const warnings: PlanWarning[] = [];
  if (dayOfWeek(input.weekStart) !== 0) {
    return {
      ok: false,
      error: { code: "INVALID_WEEK_START", weekStart: input.weekStart },
      warnings,
    };
  }
  const ctx = prepareContext(input);
  const slots = ctx.stage.slots;
  if (slots.length === 0) {
    return { ok: false, error: { code: "STAGE_NOT_SUPPORTED", stage: input.stage }, warnings };
  }

  // Locked slots stay, unless they became unsafe (e.g. allergen now marked "avoid").
  const lockedState = new PlanState();
  const lockedKeys = new Set<string>();
  for (const lock of input.locked ?? []) {
    const info = infoOf(ctx, lock.recipe);
    const unsafe =
      info.safety ??
      (slotViolation(info, lock.day, lock.slot, ctx) === "new_allergen_slot"
        ? "new_allergen_slot"
        : null);
    if (unsafe) {
      warnings.push({
        code: "LOCKED_UNSAFE_REPLACED",
        day: lock.day,
        slot: lock.slot,
        recipe: lock.recipe,
        rule: unsafe,
      });
      continue;
    }
    lockedState.place(lock.day, lock.slot, info);
    lockedKeys.add(`${lock.day}:${lock.slot}`);
  }

  const [slotMajor, dayMajor] = fillOrders(slots) as [[number, Slot][], [number, Slot][]];
  const open = slotMajor.filter(([day, slot]) => !lockedKeys.has(`${day}:${slot}`));

  // Slots that no recipe can ever fill (allergens, prep time…): fail fast with an explanation.
  const pools = new Map(
    open.map(([day, slot]) => [
      `${day}:${slot}`,
      ctx.infos.filter((info) => slotViolation(info, day, slot, ctx) === null),
    ]),
  );
  const empty = open.filter(([day, slot]) => pools.get(`${day}:${slot}`)!.length === 0);
  if (empty.length > 0) {
    const slotsInfo = empty.map(([day, slot]) => diagnoseSlot(day, slot, lockedState, ctx));
    return { ok: false, error: { code: "NOT_ENOUGH_RECIPES", slots: slotsInfo }, warnings };
  }

  // The best few complete plans (by score; ties keep the earlier attempt).
  const top: { state: PlanState; score: ScoreResult; attempt: number }[] = [];
  const failures = new Map<string, { count: number; diagnosis: SlotDiagnosis }>();

  for (let attempt = 0; attempt < ctx.config.attempts; attempt++) {
    const rng = mulberry32(input.seed * ctx.config.seedMultiplier + attempt);
    const order = attempt % 2 === 0 ? slotMajor : dayMajor;
    const state = new PlanState();
    for (const lock of input.locked ?? []) {
      if (lockedKeys.has(`${lock.day}:${lock.slot}`))
        state.place(lock.day, lock.slot, infoOf(ctx, lock.recipe));
    }
    const failedAt = fill(order, lockedKeys, pools, state, ctx, rng);
    if (failedAt) {
      const key = `${failedAt[0]}:${failedAt[1]}`;
      const known = failures.get(key);
      if (known) known.count++;
      else
        failures.set(key, {
          count: 1,
          diagnosis: diagnoseSlot(failedAt[0], failedAt[1], state, ctx),
        });
      continue;
    }
    const score = scorePlan(toPlaced(state, slots), ctx);
    const rank = top.findIndex((t) => score.total > t.score.total);
    top.splice(rank === -1 ? top.length : rank, 0, { state, score, attempt });
    top.length = Math.min(top.length, ctx.config.improveTopPlans);
  }

  if (top.length === 0) {
    const worst = [...failures.values()].sort((a, b) => b.count - a.count).slice(0, 3);
    return {
      ok: false,
      error: { code: "NOT_ENOUGH_RECIPES", slots: worst.map((f) => f.diagnosis) },
      warnings,
    };
  }

  // Improve each of the top plans; the best result wins (ties keep the higher-ranked start).
  let best: { placed: PlacedRecipe[]; score: ScoreResult; attempt: number } | null = null;
  for (const candidate of top) {
    const improved = improve(toPlaced(candidate.state, slots), candidate.score, open, pools, ctx);
    if (!best || improved.score.total > best.score.total)
      best = { ...improved, attempt: candidate.attempt };
  }
  const winner = best as NonNullable<typeof best>;
  const items = winner.placed.map(({ day, slot, info }) => ({
    day,
    slot,
    recipe: info.recipe.slug,
    locked: lockedKeys.has(`${day}:${slot}`),
  }));
  return { ok: true, items, score: winner.score, attempt: winner.attempt, warnings };
}

/**
 * Local improvement of the best plan (§4 step 4b): for each open slot, take the
 * alternative that raises the score most without breaking any hard rule; repeat
 * while something improves (at most `improvementPasses` passes). Deterministic.
 */
function improve(
  start: PlacedRecipe[],
  startScore: ScoreResult,
  open: readonly [number, Slot][],
  pools: ReadonlyMap<string, RecipeInfo[]>,
  ctx: PlannerContext,
): { placed: PlacedRecipe[]; score: ScoreResult } {
  let placed = start;
  let score = startScore;
  for (let pass = 0; pass < ctx.config.improvementPasses; pass++) {
    let changed = false;
    for (const [day, slot] of open) {
      const isTarget = (p: PlacedRecipe) => p.day === day && p.slot === slot;
      const rest = new PlanState();
      for (const p of placed) if (!isTarget(p)) rest.place(p.day, p.slot, p.info);
      for (const info of pools.get(`${day}:${slot}`)!) {
        if (planViolation(info, day, slot, rest, ctx) !== null) continue;
        const next = placed.map((p) => (isTarget(p) ? { ...p, info } : p));
        const nextScore = scorePlan(next, ctx);
        if (nextScore.total > score.total + 1e-9) {
          placed = next;
          score = nextScore;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  return { placed, score };
}

/** Fills open slots in order; returns the first slot without candidates, or null when complete. */
function fill(
  order: readonly [number, Slot][],
  lockedKeys: ReadonlySet<string>,
  pools: ReadonlyMap<string, RecipeInfo[]>,
  state: PlanState,
  ctx: PlannerContext,
  rng: Rng,
): [number, Slot] | null {
  for (const [day, slot] of order) {
    const key = `${day}:${slot}`;
    if (lockedKeys.has(key)) continue;
    const candidates = pools
      .get(key)!
      .filter((info) => planViolation(info, day, slot, state, ctx) === null);
    if (candidates.length === 0) return [day, slot];
    const pick = candidates[
      weightedIndex(
        candidates.map((c) => c.weight),
        rng,
      )
    ] as RecipeInfo;
    state.place(day, slot, pick);
  }
  return null;
}

/** Regenerates only unlocked slots (§4.7); locked items are kept. */
export function regenerateUnlocked(
  input: PlannerInput,
  items: readonly PlanItem[],
  seed: number,
): GenerateResult {
  const locked = items
    .filter((i) => i.locked)
    .map(({ day, slot, recipe }) => ({ day, slot, recipe }));
  return generatePlan({ ...input, seed, locked });
}

export type SwapResult =
  | {
      ok: true;
      items: PlanItem[];
      previous: string;
      next: string;
      scoreBefore: number;
      scoreAfter: number;
      /** Goals met before the swap but not after (empty when the swap keeps all goals). */
      worsened: ScoreRule[];
    }
  | { ok: false; error: { code: "NO_ALTERNATIVE"; diagnosis: SlotDiagnosis } };

function stateOf(items: readonly PlanItem[], ctx: PlannerContext, skip?: PlanItem): PlanState {
  const state = new PlanState();
  for (const item of items) {
    if (item !== skip) state.place(item.day, item.slot, infoOf(ctx, item.recipe));
  }
  return state;
}

const placedOf = (items: readonly PlanItem[], ctx: PlannerContext): PlacedRecipe[] =>
  items.map(({ day, slot, recipe }) => ({ day, slot, info: infoOf(ctx, recipe) }));

/**
 * Replaces one slot (§4.6) with a recipe that breaks no hard rule given the
 * rest of the plan. Prefers alternatives that keep every soft goal that was
 * met; otherwise picks the one that lowers the score the least.
 */
export function swapSlot(
  input: PlannerInput,
  items: readonly PlanItem[],
  day: number,
  slot: Slot,
  swapSeed: number,
): SwapResult {
  const ctx = prepareContext(input);
  const target = items.find((i) => i.day === day && i.slot === slot);
  if (!target) throw new Error(`No plan item at day ${day}, slot ${slot}`);

  const state = stateOf(items, ctx, target);
  const candidates = ctx.infos.filter(
    (info) => info.recipe.slug !== target.recipe && violation(info, day, slot, state, ctx) === null,
  );
  if (candidates.length === 0) {
    return {
      ok: false,
      error: {
        code: "NO_ALTERNATIVE",
        diagnosis: diagnoseSlot(day, slot, state, ctx, target.recipe),
      },
    };
  }

  const before = scorePlan(placedOf(items, ctx), ctx);
  const options = candidates.map((info) => {
    const next = items.map((i) => (i === target ? { ...i, recipe: info.recipe.slug } : i));
    const score = scorePlan(placedOf(next, ctx), ctx);
    return { info, next, score, worsened: worsenedGoals(before, score) };
  });

  const keepsGoals = options.filter((o) => o.worsened.length === 0);
  const topScore = Math.max(...options.map((o) => o.score.total));
  const pool =
    keepsGoals.length > 0 ? keepsGoals : options.filter((o) => o.score.total === topScore);
  const choice =
    pool[
      weightedIndex(
        pool.map((o) => o.info.weight),
        mulberry32(swapSeed),
      )
    ]!;

  return {
    ok: true,
    items: choice.next,
    previous: target.recipe,
    next: choice.info.recipe.slug,
    scoreBefore: before.total,
    scoreAfter: choice.score.total,
    worsened: choice.worsened,
  };
}

export interface PlanExplanation {
  score: ScoreResult;
  /** Allergens of the whole week (derived), canonical order. */
  allergens: Allergen[];
  /** New (unknown-status) allergens and the day they are first offered. */
  newAllergens: { allergen: Allergen; firstDay: number }[];
}

/** "Why" view of a plan for the UI and CLI (§4.5). */
export function explainPlan(input: PlannerInput, items: readonly PlanItem[]): PlanExplanation {
  const ctx = prepareContext(input);
  const placed = placedOf(items, ctx);
  const state = stateOf(items, ctx);
  const weekAllergens = new Set(placed.flatMap((p) => p.info.facts.allergens));
  return {
    score: scorePlan(placed, ctx),
    allergens: ALLERGENS.filter((a) => weekAllergens.has(a)),
    newAllergens: [...state.newAllergenFirstDays()]
      .map(([allergen, firstDay]) => ({ allergen, firstDay }))
      .sort((a, b) => a.firstDay - b.firstDay),
  };
}
