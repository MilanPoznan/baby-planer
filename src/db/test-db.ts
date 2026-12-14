/** Helpers for database tests (PGlite in memory; no server, no account). */
import type { Allergen, AllergenStatus, StageKey } from "@/domain/enums";
import { loadSeed } from "@/seed/load";
import { createBaby, createHousehold, setAllergenStatuses } from "./babies";
import type { Db } from "./client";
import { openPglite, type PgliteHandle } from "./pglite";
import { seedDatabase } from "./seed";
import { insertLocalUser } from "./supabase-shim";

export const PARENT_A = "00000000-0000-4000-8000-00000000000a";
export const PARENT_B = "00000000-0000-4000-8000-00000000000b";
/** 14 full months on 2026-12-07 (the WEEK of the seed planner tests). */
export const BIRTH_DATE_14_MONTHS = "2025-10-01";

/** In-memory database with all migrations, the system seed and the two parents' accounts. */
export async function openSeededDb(): Promise<PgliteHandle> {
  const handle = await openPglite();
  await seedDatabase(handle.db, loadSeed());
  await insertLocalUser(handle.db, { id: PARENT_A, email: "a@example.com" });
  await insertLocalUser(handle.db, { id: PARENT_B, email: "b@example.com" });
  return handle;
}

/** A household with two parents and one baby with the given allergen statuses. */
export async function createFamily(
  db: Db,
  options: {
    statuses?: Partial<Record<Allergen, AllergenStatus>>;
    birthDate?: string;
    stageOverride?: StageKey | null;
    paused?: boolean;
    meatMealsPerWeek?: number;
  } = {},
): Promise<{ householdId: string; babyId: string }> {
  const householdId = await createHousehold(db, {
    name: "Test",
    createdBy: PARENT_A,
    members: [
      { userId: PARENT_A, role: "owner" },
      { userId: PARENT_B, role: "member" },
    ],
  });
  const babyId = await createBaby(db, {
    householdId,
    name: "Beba",
    birthDate: options.birthDate ?? BIRTH_DATE_14_MONTHS,
    stageOverride: options.stageOverride ?? null,
    allergenIntroductionPaused: options.paused ?? false,
    ...(options.meatMealsPerWeek === undefined
      ? {}
      : { meatMealsPerWeek: options.meatMealsPerWeek }),
  });
  await setAllergenStatuses(db, babyId, options.statuses ?? {});
  return { householdId, babyId };
}

/**
 * The message of the database error behind a rejected write (Drizzle wraps
 * driver errors; the cause carries the constraint name).
 */
export async function dbError(write: Promise<unknown>): Promise<string> {
  try {
    await write;
  } catch (error) {
    const e = error as { message: string; cause?: { message?: string } };
    return e.cause?.message ?? e.message;
  }
  throw new Error("expected the database to reject the write");
}
