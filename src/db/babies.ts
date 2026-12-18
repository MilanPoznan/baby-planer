import { and, asc, desc, eq, lt, sql } from "drizzle-orm";
import type { FeedbackEntry, PlannerInput } from "@/domain/context";
import type { LocalDate } from "@/domain/dates";
import type { Allergen, AllergenStatus, Rating, StageKey } from "@/domain/enums";
import { resolveStage } from "@/domain/stages";
import type { Db } from "./client";
import {
  baby,
  babyAllergenEvent,
  babyAllergenStatus,
  babyExcludedIngredient,
  household,
  householdMember,
  ingredient,
  mealFeedback,
  recipe,
  type EXCLUSION_REASONS,
  type MEMBER_ROLES,
  type REACTION_SEVERITIES,
} from "./schema";

/** Household, baby profile and feedback; and the planner input built from them. */

export type MemberRole = (typeof MEMBER_ROLES)[number];
export type ReactionSeverity = (typeof REACTION_SEVERITIES)[number];
export type ExclusionReason = (typeof EXCLUSION_REASONS)[number];

export async function createHousehold(
  db: Db,
  input: {
    name: string;
    createdBy?: string | null;
    members?: readonly { userId: string; role: MemberRole; displayName?: string }[];
  },
): Promise<string> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(household)
      .values({ name: input.name, createdBy: input.createdBy ?? null })
      .returning({ id: household.id });
    const id = row!.id;
    if (input.members?.length) {
      await tx.insert(householdMember).values(
        input.members.map((m) => ({
          householdId: id,
          userId: m.userId,
          role: m.role,
          displayName: m.displayName ?? null,
        })),
      );
    }
    return id;
  });
}

export async function createBaby(
  db: Db,
  input: {
    householdId: string;
    name: string;
    birthDate: LocalDate;
    stageOverride?: StageKey | null;
    allergenIntroductionPaused?: boolean;
    meatMealsPerWeek?: number;
  },
): Promise<string> {
  const [row] = await db
    .insert(baby)
    .values({
      householdId: input.householdId,
      name: input.name,
      birthDate: input.birthDate,
      stageOverride: input.stageOverride ?? null,
      allergenIntroductionPaused: input.allergenIntroductionPaused ?? false,
      ...(input.meatMealsPerWeek === undefined ? {} : { meatMealsPerWeek: input.meatMealsPerWeek }),
    })
    .returning({ id: baby.id });
  return row!.id;
}

/** The household's choice at onboarding (0–14); the planner aims for at least this many. */
export async function setMeatMealsPerWeek(db: Db, babyId: string, meals: number) {
  await db.update(baby).set({ meatMealsPerWeek: meals }).where(eq(baby.id, babyId));
}

export async function setIntroductionPaused(db: Db, babyId: string, paused: boolean) {
  await db.update(baby).set({ allergenIntroductionPaused: paused }).where(eq(baby.id, babyId));
}

export interface BabyAllergens {
  id: string;
  name: string;
  /** The household's time zone (its "today" decides which week is "this week"). */
  timezone: string;
  /** Allergens without a row are `unknown`; an empty object means the parent hasn't filled it in. */
  statuses: Partial<Record<Allergen, AllergenStatus>>;
}

/**
 * A baby's name, household time zone and allergen statuses (allergen and plan screens);
 * null when not visible to the user.
 */
export async function loadBabyAllergens(db: Db, babyId: string): Promise<BabyAllergens | null> {
  const [row] = await db
    .select({ id: baby.id, name: baby.name, timezone: household.timezone })
    .from(baby)
    .innerJoin(household, eq(household.id, baby.householdId))
    .where(eq(baby.id, babyId));
  if (!row) return null;
  const statuses = await db
    .select({ allergen: babyAllergenStatus.allergen, status: babyAllergenStatus.status })
    .from(babyAllergenStatus)
    .where(eq(babyAllergenStatus.babyId, babyId));
  return { ...row, statuses: Object.fromEntries(statuses.map((s) => [s.allergen, s.status])) };
}

/** Sets (inserts or replaces) the status of the given allergens; others are left as they are. */
export async function setAllergenStatuses(
  db: Db,
  babyId: string,
  statuses: Partial<Record<Allergen, AllergenStatus>>,
) {
  const values = Object.entries(statuses).map(([allergen, status]) => ({
    babyId,
    allergen: allergen as Allergen,
    status: status as AllergenStatus,
  }));
  if (values.length === 0) return;
  await db
    .insert(babyAllergenStatus)
    .values(values)
    .onConflictDoUpdate({
      target: [babyAllergenStatus.babyId, babyAllergenStatus.allergen],
      set: { status: sql`excluded.status`, updatedAt: sql`now()` },
    });
}

/** Adds an entry to the allergen introduction log (§7). */
export async function logAllergenEvent(
  db: Db,
  input: {
    babyId: string;
    allergen: Allergen;
    occurredOn: LocalDate;
    reaction?: ReactionSeverity;
    recipeId?: string | null;
    planItemId?: string | null;
    notes?: string | null;
    createdBy?: string | null;
  },
): Promise<string> {
  const [row] = await db
    .insert(babyAllergenEvent)
    .values({
      babyId: input.babyId,
      allergen: input.allergen,
      occurredOn: input.occurredOn,
      reaction: input.reaction ?? "none",
      recipeId: input.recipeId ?? null,
      planItemId: input.planItemId ?? null,
      notes: input.notes ?? null,
      createdBy: input.createdBy ?? null,
    })
    .returning({ id: babyAllergenEvent.id });
  return row!.id;
}

async function idBySlug(db: Db, table: typeof ingredient | typeof recipe, slug: string) {
  const [row] = await db.select({ id: table.id }).from(table).where(eq(table.slug, slug));
  if (!row) throw new Error(`Unknown slug "${slug}"`);
  return row.id;
}

export async function excludeIngredient(
  db: Db,
  babyId: string,
  ingredientSlug: string,
  reason: ExclusionReason,
) {
  const ingredientId = await idBySlug(db, ingredient, ingredientSlug);
  await db
    .insert(babyExcludedIngredient)
    .values({ babyId, ingredientId, reason })
    .onConflictDoUpdate({
      target: [babyExcludedIngredient.babyId, babyExcludedIngredient.ingredientId],
      set: { reason },
    });
}

export async function addFeedback(
  db: Db,
  input: {
    babyId: string;
    recipe: string;
    rating: Rating;
    givenOn: LocalDate;
    planItemId?: string | null;
    notes?: string | null;
    givenBy?: string | null;
  },
): Promise<string> {
  const [row] = await db
    .insert(mealFeedback)
    .values({
      babyId: input.babyId,
      recipeId: await idBySlug(db, recipe, input.recipe),
      rating: input.rating,
      givenOn: input.givenOn,
      planItemId: input.planItemId ?? null,
      notes: input.notes ?? null,
      givenBy: input.givenBy ?? null,
    })
    .returning({ id: mealFeedback.id });
  return row!.id;
}

/** The baby-specific part of the planner input (everything except recipes, catalog and seed). */
export type PlannerProfile = Required<
  Pick<
    PlannerInput,
    | "stage"
    | "ageMonths"
    | "allergenStatus"
    | "lastAllergenIntroducedOn"
    | "allergenIntroductionPaused"
    | "excludedIngredients"
    | "feedback"
  >
>;

export type ProfileError =
  | { code: "BABY_NOT_FOUND"; babyId: string }
  /** Younger than 6 or older than 35 months on weekStart, without a manual stage. */
  | { code: "AGE_OUT_OF_RANGE"; ageMonths: number };

export type ProfileResult =
  | {
      ok: true;
      householdId: string;
      profile: PlannerProfile;
      /** Household setting, goes into the planner config (`meatMealsPerWeekMin`). */
      meatMealsPerWeek: number;
    }
  | { ok: false; error: ProfileError };

/**
 * Builds the planner profile of a baby for the week starting on `weekStart`:
 * stage and age on that Monday, allergen statuses, the last introduction from
 * the log before the week (§7), excluded ingredients and all feedback (§8).
 */
export async function loadPlannerProfile(
  db: Db,
  babyId: string,
  weekStart: LocalDate,
): Promise<ProfileResult> {
  const [row] = await db.select().from(baby).where(eq(baby.id, babyId));
  if (!row) return { ok: false, error: { code: "BABY_NOT_FOUND", babyId } };
  const { ageMonths, effective } = resolveStage(
    { birthDate: row.birthDate, stageOverride: row.stageOverride },
    weekStart,
  );
  if (effective === null) return { ok: false, error: { code: "AGE_OUT_OF_RANGE", ageMonths } };

  const statuses = await db
    .select({ allergen: babyAllergenStatus.allergen, status: babyAllergenStatus.status })
    .from(babyAllergenStatus)
    .where(eq(babyAllergenStatus.babyId, babyId));

  const [lastIntroduction] = await db
    .select({ occurredOn: babyAllergenEvent.occurredOn })
    .from(babyAllergenEvent)
    .where(and(eq(babyAllergenEvent.babyId, babyId), lt(babyAllergenEvent.occurredOn, weekStart)))
    .orderBy(desc(babyAllergenEvent.occurredOn))
    .limit(1);

  const excluded = await db
    .select({ slug: ingredient.slug })
    .from(babyExcludedIngredient)
    .innerJoin(ingredient, eq(ingredient.id, babyExcludedIngredient.ingredientId))
    .where(eq(babyExcludedIngredient.babyId, babyId))
    .orderBy(asc(ingredient.slug));

  // Oldest first, so on the same day the rating entered last counts as the latest (§8).
  const feedback = await db
    .select({ recipe: recipe.slug, rating: mealFeedback.rating, givenOn: mealFeedback.givenOn })
    .from(mealFeedback)
    .innerJoin(recipe, eq(recipe.id, mealFeedback.recipeId))
    .where(eq(mealFeedback.babyId, babyId))
    .orderBy(asc(mealFeedback.givenOn), asc(mealFeedback.seq));

  return {
    ok: true,
    householdId: row.householdId,
    meatMealsPerWeek: row.meatMealsPerWeek,
    profile: {
      stage: effective,
      ageMonths,
      allergenStatus: Object.fromEntries(statuses.map((s) => [s.allergen, s.status])),
      lastAllergenIntroducedOn: lastIntroduction?.occurredOn ?? null,
      allergenIntroductionPaused: row.allergenIntroductionPaused,
      excludedIngredients: excluded.map((e) => e.slug),
      feedback: feedback satisfies FeedbackEntry[],
    },
  };
}
