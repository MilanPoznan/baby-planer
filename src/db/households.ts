import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import type { Db } from "./client";
import type { Allergen, AllergenStatus } from "@/domain/enums";
import { createBaby, type MemberRole } from "./babies";
import { baby, babyAllergenStatus, household, householdInvite, householdMember } from "./schema";

/**
 * Households, members and invitations as the signed-in user (M4). Call these inside `asUser`:
 * row level security decides what is visible, the functions below only shape the data.
 */

export interface MyHousehold {
  id: string;
  name: string;
  role: MemberRole;
}

/** The households the signed-in user belongs to, oldest first. */
export async function loadMyHouseholds(db: Db): Promise<MyHousehold[]> {
  return db
    .select({ id: household.id, name: household.name, role: householdMember.role })
    .from(householdMember)
    .innerJoin(household, eq(household.id, householdMember.householdId))
    .where(eq(householdMember.userId, sql`auth.uid()`))
    .orderBy(asc(householdMember.joinedAt), asc(household.id));
}

/** A new household with the signed-in user as its owner. */
export async function createMyHousehold(
  db: Db,
  input: { name: string; displayName?: string | null },
): Promise<string> {
  const rows = await db.execute<{ id: string }>(
    sql`SELECT public.create_household(${input.name}, ${input.displayName ?? null}) AS id`,
  );
  return rowsOf<{ id: string }>(rows)[0]!.id;
}

/**
 * First visit: the household (signed-in user as owner) and the baby, in the caller's transaction
 * so a failure leaves neither behind. Returns null when the user already has a household (a form
 * sent twice must not create a second one).
 */
export async function setUpMyHousehold(
  db: Db,
  input: { householdName: string; displayName: string; babyName: string; birthDate: string },
): Promise<{ householdId: string; babyId: string } | null> {
  if ((await loadMyHouseholds(db)).length > 0) return null;
  const householdId = await createMyHousehold(db, {
    name: input.householdName,
    displayName: input.displayName,
  });
  const babyId = await createBaby(db, {
    householdId,
    name: input.babyName,
    birthDate: input.birthDate,
  });
  return { householdId, babyId };
}

export interface HouseholdOverview {
  id: string;
  name: string;
  /** IANA time zone of the household ("today" for ages and plans). */
  timezone: string;
  members: { userId: string; role: MemberRole; displayName: string | null }[];
  babies: {
    id: string;
    name: string;
    birthDate: string;
    /** Empty until a parent fills in the allergen screen; missing allergens are `unknown`. */
    allergens: Partial<Record<Allergen, AllergenStatus>>;
  }[];
  /** Invitations still waiting: not accepted and not expired. */
  openInvites: { code: string; expiresAt: Date }[];
}

/** Everything the home screen shows about one household; null when it is not the user's. */
export async function loadHouseholdOverview(
  db: Db,
  householdId: string,
  now: Date,
): Promise<HouseholdOverview | null> {
  const [row] = await db.select().from(household).where(eq(household.id, householdId));
  if (!row) return null;
  const members = await db
    .select({
      userId: householdMember.userId,
      role: householdMember.role,
      displayName: householdMember.displayName,
    })
    .from(householdMember)
    .where(eq(householdMember.householdId, householdId))
    .orderBy(asc(householdMember.joinedAt), asc(householdMember.userId));
  const babyRows = await db
    .select({ id: baby.id, name: baby.name, birthDate: baby.birthDate })
    .from(baby)
    .where(eq(baby.householdId, householdId))
    .orderBy(asc(baby.createdAt), asc(baby.id));
  const statuses = await db
    .select({
      babyId: babyAllergenStatus.babyId,
      allergen: babyAllergenStatus.allergen,
      status: babyAllergenStatus.status,
    })
    .from(babyAllergenStatus)
    .innerJoin(baby, eq(baby.id, babyAllergenStatus.babyId))
    .where(eq(baby.householdId, householdId));
  const babies = babyRows.map((b) => ({
    ...b,
    allergens: Object.fromEntries(
      statuses.filter((s) => s.babyId === b.id).map((s) => [s.allergen, s.status]),
    ) as Partial<Record<Allergen, AllergenStatus>>,
  }));
  const openInvites = await db
    .select({ code: householdInvite.code, expiresAt: householdInvite.expiresAt })
    .from(householdInvite)
    .where(
      and(
        eq(householdInvite.householdId, householdId),
        isNull(householdInvite.acceptedBy),
        gt(householdInvite.expiresAt, now),
      ),
    )
    .orderBy(asc(householdInvite.createdAt), asc(householdInvite.id));
  return { id: row.id, name: row.name, timezone: row.timezone, members, babies, openInvites };
}

/** A new invitation link code for the household (valid 7 days, for one person). */
export async function createInvite(
  db: Db,
  householdId: string,
  createdBy: string,
): Promise<{ code: string; expiresAt: Date }> {
  const [row] = await db
    .insert(householdInvite)
    .values({ householdId, createdBy })
    .returning({ code: householdInvite.code, expiresAt: householdInvite.expiresAt });
  return row!;
}

export const INVITE_ERRORS = ["INVITE_NOT_FOUND", "INVITE_USED", "INVITE_EXPIRED"] as const;
export type InviteError = (typeof INVITE_ERRORS)[number];

export type AcceptInviteResult =
  { ok: true; householdId: string } | { ok: false; error: InviteError };

/** Joins the household of an invitation as the signed-in user (see `accept_invite()` in SQL). */
export async function acceptInvite(
  db: Db,
  code: string,
  displayName: string | null = null,
): Promise<AcceptInviteResult> {
  try {
    // A savepoint, so a refused invitation does not abort the caller's transaction.
    return await db.transaction(async (tx) => {
      const rows = await tx.execute<{ id: string }>(
        sql`SELECT public.accept_invite(${code}, ${displayName}) AS id`,
      );
      return { ok: true as const, householdId: rowsOf<{ id: string }>(rows)[0]!.id };
    });
  } catch (error) {
    const known = INVITE_ERRORS.find((code) => databaseMessage(error) === code);
    if (known) return { ok: false, error: known };
    throw error;
  }
}

/** PGlite returns `{ rows }`, postgres-js returns the rows array itself. */
function rowsOf<T>(result: unknown): T[] {
  return Array.isArray(result) ? (result as T[]) : (result as { rows: T[] }).rows;
}

/** Drizzle wraps driver errors; the database's own message is on `cause`. */
export function databaseMessage(error: unknown): string {
  const cause = (error as { cause?: { message?: unknown } } | null)?.cause;
  return typeof cause?.message === "string" ? cause.message : String(error);
}
