import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DAYS, SLOTS } from "@/domain/enums";
import { buildShoppingList } from "@/domain/shopping";
import { CATALOG, RECIPES, WEEK, allIntroduced } from "@/seed/planner-fixture";
import type { Db } from "./client";
import { generateAndSavePlan } from "./planning";
import { updatePlanItem } from "./plans";
import {
  addManualShoppingItem,
  loadShoppingList,
  setShoppingItemChecked,
  syncShoppingList,
} from "./shopping";
import { PARENT_B, createFamily, openSeededDb } from "./test-db";

// A plan takes ~0.1 s locally, but several seconds on CI next to the 200-seed property tests.
vi.setConfig({ testTimeout: 60_000 });

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await openSeededDb());
}, 60_000);
afterAll(() => close());

async function newPlan() {
  const { babyId } = await createFamily(db, { statuses: allIntroduced({ peanut: "avoid" }) });
  const result = await generateAndSavePlan(db, { babyId, weekStart: WEEK, seed: 5 });
  if (!result.ok) throw new Error(result.error.code);
  return result;
}

async function setAllStatuses(planId: string, status: "planned" | "skipped") {
  for (const day of DAYS)
    for (const slot of SLOTS) await updatePlanItem(db, planId, day, slot, { status });
}

describe("shopping list in the database (§10)", () => {
  it("stores exactly the domain list of the plan, one row per ingredient and unit", async () => {
    const { planId, items } = await newPlan();
    const stored = await syncShoppingList(db, planId);
    const expected = buildShoppingList(items, RECIPES, CATALOG);
    const view = (list: readonly { key: string; amount: number | null; category: string }[]) =>
      list
        .map(({ key, amount, category }) => ({ key, amount, category }))
        .sort((a, b) => (a.key < b.key ? -1 : 1));
    expect(view(stored)).toEqual(view(expected));
    expect(stored.every((i) => i.source === "plan" && !i.checked && !i.noLongerNeeded)).toBe(true);
  });

  it("syncing again changes nothing", async () => {
    const { planId } = await newPlan();
    const first = await syncShoppingList(db, planId);
    expect(await syncShoppingList(db, planId)).toEqual(first);
  });

  it("keeps checked and manual items; lines no longer needed are flagged, and return when needed again", async () => {
    const { planId } = await newPlan();
    const [first] = await syncShoppingList(db, planId);
    await setShoppingItemChecked(db, first!.id, true, PARENT_B);
    await addManualShoppingItem(db, planId, { label: "Pelene" });

    await setAllStatuses(planId, "skipped"); // nothing to cook ⇒ nothing from the plan is needed
    const skipped = await syncShoppingList(db, planId);
    const fromPlan = skipped.filter((i) => i.source === "plan");
    expect(fromPlan.every((i) => i.noLongerNeeded)).toBe(true);
    expect(fromPlan.find((i) => i.id === first!.id)?.checked).toBe(true);
    expect(skipped.filter((i) => i.source === "manual").map((i) => i.label)).toEqual(["Pelene"]);

    await setAllStatuses(planId, "planned");
    const back = await syncShoppingList(db, planId);
    expect(back.filter((i) => i.noLongerNeeded)).toEqual([]);
    expect(back.find((i) => i.id === first!.id)?.checked).toBe(true);
    expect(await loadShoppingList(db, planId)).toEqual(back);
  });

  it("a swap updates the amounts of the ingredients it touches", async () => {
    const { planId, items } = await newPlan();
    await syncShoppingList(db, planId);
    const lunch = items.find((i) => i.day === 0 && i.slot === "lunch")!;
    const other = items.find((i) => i.slot === "lunch" && i.recipe !== lunch.recipe)!.recipe;
    await updatePlanItem(db, planId, 0, "lunch", { recipe: other });
    const swapped = items.map((i) => (i === lunch ? { ...i, recipe: other } : i));
    const expected = buildShoppingList(swapped, RECIPES, CATALOG);
    const stored = (await syncShoppingList(db, planId)).filter((i) => !i.noLongerNeeded);
    expect(new Map(stored.map((i) => [i.key, i.amount]))).toEqual(
      new Map(expected.map((l) => [l.key, l.amount])),
    );
  });
});
