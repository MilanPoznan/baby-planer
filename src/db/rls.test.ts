import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { WEEK, allIntroduced } from "@/seed/planner-fixture";
import { asAnonymous, asUser } from "./as-user";
import { createBaby, loadBabyAllergens, loadPlannerProfile, setAllergenStatuses } from "./babies";
import { loadPlannableRecipes } from "./catalog";
import type { Db } from "./client";
import {
  acceptInvite,
  createInvite,
  createMyHousehold,
  loadHouseholdOverview,
  loadMyHouseholds,
  setUpMyHousehold,
} from "./households";
import { generateAndSavePlan, regeneratePlan, setMealLocked, swapPlanMeal } from "./planning";
import { loadActivePlan, updatePlanItem } from "./plans";
import * as t from "./schema";
import {
  addManualShoppingItem,
  deleteShoppingItem,
  loadShoppingList,
  setShoppingItemChecked,
  syncShoppingList,
} from "./shopping";
import { insertLocalUser } from "./supabase-shim";
import { BIRTH_DATE_14_MONTHS, PARENT_A, PARENT_B, dbError, openSeededDb } from "./test-db";

// Row level security (M4 done criterion): two accounts in one household see the same data,
// a third account sees nothing. Plans take ~0.1 s locally, several seconds on a busy CI runner.
vi.setConfig({ testTimeout: 60_000 });

const OUTSIDER = "00000000-0000-4000-8000-00000000000c";
const NOW = new Date("2026-12-01T10:00:00Z");

let db: Db;
let close: () => Promise<void>;
let householdId: string;
let babyId: string;
let planId: string;
let inviteCode: string;

beforeAll(async () => {
  ({ db, close } = await openSeededDb());
  await insertLocalUser(db, { id: OUTSIDER, email: "c@example.com" });

  // Parent A signs up, creates the household and the baby, plans a week and invites parent B.
  await asUser(db, PARENT_A, async (tx) => {
    householdId = await createMyHousehold(tx, { name: "Porodica A", displayName: "Milan" });
    babyId = await createBaby(tx, { householdId, name: "Beba", birthDate: BIRTH_DATE_14_MONTHS });
    await setAllergenStatuses(tx, babyId, allIntroduced({ peanut: "avoid" }));
    const plan = await generateAndSavePlan(tx, {
      babyId,
      weekStart: WEEK,
      seed: 7,
      generatedBy: PARENT_A,
    });
    if (!plan.ok) throw new Error(plan.error.code);
    planId = plan.planId;
    await syncShoppingList(tx, planId);
    inviteCode = (await createInvite(tx, householdId, PARENT_A)).code;
  });
  const accepted = await asUser(db, PARENT_B, (tx) => acceptInvite(tx, inviteCode, "Supruga"));
  if (!accepted.ok) throw new Error(accepted.error);
}, 120_000);
afterAll(() => close());

const asA = <T>(fn: (tx: Db) => Promise<T>) => asUser(db, PARENT_A, fn);
const asB = <T>(fn: (tx: Db) => Promise<T>) => asUser(db, PARENT_B, fn);
const asC = <T>(fn: (tx: Db) => Promise<T>) => asUser(db, OUTSIDER, fn);

describe("row level security: setup", () => {
  it("is on for every table, and the allergen view reads with the caller's rights", async () => {
    // PGlite returns `{ rows }` (the shared Db type leaves query results untyped).
    const rows = async <T>(query: ReturnType<typeof sql>) =>
      ((await db.execute(query)) as unknown as { rows: T[] }).rows;
    expect(
      await rows(
        sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity`,
      ),
    ).toEqual([]);
    const [view] = await rows<{ options: string[] }>(
      sql`SELECT reloptions AS options FROM pg_class WHERE relname = 'recipe_allergen'`,
    );
    expect(view?.options).toContain("security_invoker=true");
  });

  it("a visitor who is not signed in sees nothing, not even the catalog, and can't write", async () => {
    await asAnonymous(db, async (tx) => {
      expect(await tx.select().from(t.household)).toEqual([]);
      expect(await tx.select().from(t.baby)).toEqual([]);
      expect(await tx.select().from(t.plan)).toEqual([]);
      expect(await tx.select().from(t.recipe)).toEqual([]);
      expect(await tx.select().from(t.ingredient)).toEqual([]);
    });
    expect(
      await dbError(asAnonymous(db, (tx) => tx.insert(t.household).values({ name: "X" }))),
    ).toMatch(/row-level security/);
    expect(await dbError(asAnonymous(db, (tx) => createMyHousehold(tx, { name: "X" })))).toMatch(
      /permission denied for function create_household/,
    );
  });
});

describe("two parents in one household see the same data (M4 done criterion)", () => {
  it("both see the household, both members and the baby", async () => {
    for (const as of [asA, asB]) {
      expect(await as((tx) => loadMyHouseholds(tx))).toEqual([
        { id: householdId, name: "Porodica A", role: as === asA ? "owner" : "member" },
      ]);
      const overview = await as((tx) => loadHouseholdOverview(tx, householdId, NOW));
      expect(overview?.members.map((m) => [m.userId, m.role, m.displayName])).toEqual([
        [PARENT_A, "owner", "Milan"],
        [PARENT_B, "member", "Supruga"],
      ]);
      expect(overview?.babies.map((b) => b.id)).toEqual([babyId]);
    }
  });

  it("both see the same plan and the same shopping list, and both can change them", async () => {
    const planOf = (as: typeof asA) => as((tx) => loadActivePlan(tx, babyId, WEEK));
    const fromA = await planOf(asA);
    expect(fromA?.id).toBe(planId);
    expect(await planOf(asB)).toEqual(fromA);
    expect(await asB((tx) => loadShoppingList(tx, planId))).toEqual(
      await asA((tx) => loadShoppingList(tx, planId)),
    );

    await asB((tx) => updatePlanItem(tx, planId, 0, "lunch", { locked: true }, PARENT_B));
    const seenByA = await planOf(asA);
    expect(seenByA?.items.find((i) => i.day === 0 && i.slot === "lunch")?.locked).toBe(true);
  });

  it("parent B swaps a meal and parent A sees it; an outsider can't swap, lock or regenerate", async () => {
    const swap = await asB((tx) =>
      swapPlanMeal(tx, { planId, day: 2, slot: "dinner", seed: 3, changedBy: PARENT_B }),
    );
    if (!swap.ok) throw new Error(swap.error.code);
    const seenByA = await asA((tx) => loadActivePlan(tx, babyId, WEEK));
    expect(seenByA?.items.find((i) => i.day === 2 && i.slot === "dinner")).toMatchObject({
      recipe: swap.next.slug,
      swappedFrom: swap.previous.slug,
    });

    const hidden = { ok: false, error: { code: "PLAN_NOT_ACTIVE" } };
    expect(
      await asC((tx) => swapPlanMeal(tx, { planId, day: 2, slot: "dinner", seed: 1 })),
    ).toEqual(hidden);
    expect(
      await asC((tx) => setMealLocked(tx, { planId, day: 2, slot: "dinner", locked: true })),
    ).toEqual(hidden);
    expect(await asC((tx) => regeneratePlan(tx, { planId, seed: 1 }))).toEqual({
      ...hidden,
      warnings: [],
    });
  });

  it("parent B checks an item and adds one, parent A sees both; an outsider can't touch them", async () => {
    const [item] = await asB((tx) => loadShoppingList(tx, planId));
    await asB((tx) => setShoppingItemChecked(tx, item!.id, true, PARENT_B));
    const manualId = await asB((tx) => addManualShoppingItem(tx, planId, { label: "Pelene" }));
    const seenByA = await asA((tx) => loadShoppingList(tx, planId));
    expect(seenByA.find((i) => i.id === item!.id)?.checked).toBe(true);
    expect(seenByA.find((i) => i.id === manualId)?.label).toBe("Pelene");

    await asC((tx) => setShoppingItemChecked(tx, item!.id, false, OUTSIDER));
    expect(await asC((tx) => deleteShoppingItem(tx, manualId))).toBe(false);
    const after = await asA((tx) => loadShoppingList(tx, planId));
    expect(after.find((i) => i.id === item!.id)?.checked).toBe(true);
    expect(after.find((i) => i.id === manualId)).toBeDefined();
  });

  it("the planner reads the baby profile and the catalog through the same rules", async () => {
    const profile = await asB((tx) => loadPlannerProfile(tx, babyId, WEEK));
    expect(profile).toMatchObject({ ok: true, householdId, profile: { stage: "12_18" } });
  });
});

describe("a third account sees nothing of that household", () => {
  it("no household, member, baby, plan, shopping item, rating or invitation", async () => {
    await asC(async (tx) => {
      expect(await loadMyHouseholds(tx)).toEqual([]);
      expect(await loadHouseholdOverview(tx, householdId, NOW)).toBeNull();
      expect(await loadActivePlan(tx, babyId, WEEK)).toBeNull();
      expect(await loadShoppingList(tx, planId)).toEqual([]);
      expect(await loadPlannerProfile(tx, babyId, WEEK)).toMatchObject({
        ok: false,
        error: { code: "BABY_NOT_FOUND" },
      });
      for (const table of [
        t.householdMember,
        t.householdInvite,
        t.baby,
        t.babyAllergenStatus,
        t.plan,
        t.planItem,
        t.mealFeedback,
        t.shoppingItem,
      ]) {
        expect(await tx.select().from(table)).toEqual([]);
      }
    });
  });

  it("can't write into it either", async () => {
    expect(
      await dbError(
        asC((tx) => createBaby(tx, { householdId, name: "Uljez", birthDate: "2025-01-01" })),
      ),
    ).toMatch(/row-level security/);
    expect(await dbError(asC((tx) => createInvite(tx, householdId, OUTSIDER)))).toMatch(
      /row-level security/,
    );
    // Updates and deletes of rows you can't see change nothing.
    await asC((tx) => tx.update(t.household).set({ name: "Hakovano" }));
    await asC((tx) => tx.delete(t.plan));
    const [row] = await db.select().from(t.household).where(eq(t.household.id, householdId));
    expect(row?.name).toBe("Porodica A");
    expect(await asA((tx) => loadActivePlan(tx, babyId, WEEK))).not.toBeNull();
  });

  it("sees the system recipes like everyone signed in", async () => {
    expect(await asC((tx) => loadPlannableRecipes(tx, householdId))).toHaveLength(96);
  });
});

describe("invitations", () => {
  it("are used once: the same link does not let a third person in", async () => {
    expect(await asC((tx) => acceptInvite(tx, inviteCode))).toEqual({
      ok: false,
      error: "INVITE_USED",
    });
    // Opening it again as the person who accepted it is fine.
    expect(await asB((tx) => acceptInvite(tx, inviteCode))).toEqual({ ok: true, householdId });
  });

  it("expire after 7 days; an unknown code is refused", async () => {
    const [invite] = await db
      .insert(t.householdInvite)
      .values({ householdId, createdBy: PARENT_A })
      .returning();
    const days = (invite!.expiresAt.getTime() - invite!.createdAt.getTime()) / 86_400_000;
    expect(days).toBeCloseTo(7);
    await db
      .update(t.householdInvite)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(t.householdInvite.id, invite!.id));
    expect(await asC((tx) => acceptInvite(tx, invite!.code))).toEqual({
      ok: false,
      error: "INVITE_EXPIRED",
    });
    expect(await asC((tx) => acceptInvite(tx, "nepostojeci-kod"))).toEqual({
      ok: false,
      error: "INVITE_NOT_FOUND",
    });
  });

  it("a member opening a new link of their own household leaves it for someone else", async () => {
    const { code } = await asA((tx) => createInvite(tx, householdId, PARENT_A));
    expect(await asB((tx) => acceptInvite(tx, code))).toEqual({ ok: true, householdId });
    const open = await asA((tx) => loadHouseholdOverview(tx, householdId, NOW));
    expect(open?.openInvites.map((i) => i.code)).toContain(code);
  });

  it("nobody can make themselves the owner, and only the owner can delete the household", async () => {
    await asB((tx) =>
      tx
        .update(t.householdMember)
        .set({ role: "owner" })
        .where(eq(t.householdMember.userId, PARENT_B)),
    );
    expect((await asB((tx) => loadMyHouseholds(tx)))[0]?.role).toBe("member");
    await asB((tx) => tx.delete(t.household).where(eq(t.household.id, householdId)));
    expect(await asA((tx) => loadMyHouseholds(tx))).toHaveLength(1);
  });
});

describe("allergen screen", () => {
  it("both parents see the baby's allergen statuses, an outsider sees nothing", async () => {
    const forB = await asB((tx) => loadBabyAllergens(tx, babyId));
    expect(forB).toMatchObject({ id: babyId, name: "Beba", timezone: "Europe/Belgrade" });
    expect(forB!.statuses).toMatchObject({ egg: "introduced_ok", peanut: "avoid" });
    const overview = await asA((tx) => loadHouseholdOverview(tx, householdId, NOW));
    expect(overview!.babies[0]!.allergens).toEqual(forB!.statuses);
    expect(await asC((tx) => loadBabyAllergens(tx, babyId))).toBeNull();
  });

  it("parent B's change is what parent A sees", async () => {
    await asB((tx) => setAllergenStatuses(tx, babyId, { sesame: "reaction" }));
    expect((await asA((tx) => loadBabyAllergens(tx, babyId)))!.statuses.sesame).toBe("reaction");
    await asB((tx) => setAllergenStatuses(tx, babyId, { sesame: "introduced_ok" }));
  });
});

describe("first visit", () => {
  it("creates the household with the user as owner and the baby, once", async () => {
    const newcomer = "00000000-0000-4000-8000-00000000000d";
    await insertLocalUser(db, { id: newcomer, email: "d@example.com" });
    const input = {
      householdName: "Porodica D",
      displayName: "Dana",
      babyName: "Mia",
      birthDate: BIRTH_DATE_14_MONTHS,
    };
    const asD = <T>(fn: (tx: Db) => Promise<T>) => asUser(db, newcomer, fn);
    const created = await asD((tx) => setUpMyHousehold(tx, input));
    expect(created).not.toBeNull();
    const overview = await asD((tx) => loadHouseholdOverview(tx, created!.householdId, NOW));
    expect(overview).toMatchObject({
      name: "Porodica D",
      timezone: "Europe/Belgrade",
      members: [{ userId: newcomer, role: "owner", displayName: "Dana" }],
      // No allergen statuses yet: the home screen asks for them before the first plan.
      babies: [
        { id: created!.babyId, name: "Mia", birthDate: BIRTH_DATE_14_MONTHS, allergens: {} },
      ],
    });
    // The form sent twice: still one household.
    expect(await asD((tx) => setUpMyHousehold(tx, input))).toBeNull();
    expect(await asD((tx) => loadMyHouseholds(tx))).toHaveLength(1);
    // Parent A's household does not see it.
    expect(await asA((tx) => loadHouseholdOverview(tx, created!.householdId, NOW))).toBeNull();
  });
});

describe("household recipes (ready for M6)", () => {
  it("a household's own recipe and its allergens are visible only to its members", async () => {
    const [egg] = await db.select().from(t.ingredient).where(eq(t.ingredient.slug, "jaje"));
    const [own] = await db
      .insert(t.recipe)
      .values({
        slug: "nasa-kajgana",
        name: "Naša kajgana",
        prepMinutes: 5,
        baseServings: 1,
        main: "egg",
        source: "user",
        status: "active",
        householdId,
      })
      .returning();
    await db
      .insert(t.recipeIngredient)
      .values({ recipeId: own!.id, position: 1, ingredientId: egg!.id, amount: 1, unit: "pcs" });
    const allergensOf = (tx: Db) =>
      tx.select().from(t.recipeAllergen).where(eq(t.recipeAllergen.recipeId, own!.id));

    expect(await asB(allergensOf)).toEqual([{ recipeId: own!.id, allergen: "egg" }]);
    expect(await asC(allergensOf)).toEqual([]);
    expect(await asC((tx) => tx.select().from(t.recipe).where(eq(t.recipe.id, own!.id)))).toEqual(
      [],
    );
  });
});
