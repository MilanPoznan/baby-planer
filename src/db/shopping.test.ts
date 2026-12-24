import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DAYS, SLOTS } from "@/domain/enums";
import { DEFAULT_PLANNER_CONFIG } from "@/domain/config";
import { buildShoppingList, roundForDisplay } from "@/domain/shopping";
import { CATALOG, RECIPES, WEEK, allIntroduced } from "@/seed/planner-fixture";
import type { Db } from "./client";
import { generateAndSavePlan, regeneratePlan, swapPlanMeal } from "./planning";
import { loadPlan, updatePlanItem } from "./plans";
import {
  addManualShoppingItem,
  deleteShoppingItem,
  loadShoppingList,
  loadWeekShoppingList,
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
  return { ...result, babyId };
}

const amounts = (list: readonly { key: string; amount: number | null }[]) =>
  new Map(list.map((i) => [i.key, i.amount]));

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

describe("the list follows the plan screen (M5)", () => {
  it("a new plan comes with its list; a swap updates it", async () => {
    const { planId, items } = await newPlan();
    expect(amounts(await loadShoppingList(db, planId))).toEqual(
      amounts(buildShoppingList(items, RECIPES, CATALOG)),
    );

    const swap = await swapPlanMeal(db, { planId, day: 1, slot: "lunch", seed: 2 });
    if (!swap.ok) throw new Error(swap.error.code);
    const current = (await loadPlan(db, planId))!.items;
    const needed = (await loadShoppingList(db, planId)).filter((i) => !i.noLongerNeeded);
    expect(amounts(needed)).toEqual(amounts(buildShoppingList(current, RECIPES, CATALOG)));
  });

  it("making the plan again keeps the list: checked and manual items move to the new plan", async () => {
    const { planId, babyId } = await newPlan();
    const [first] = await loadShoppingList(db, planId);
    await setShoppingItemChecked(db, first!.id, true, PARENT_B);
    const manualId = await addManualShoppingItem(db, planId, { label: "Pelene" });

    const again = await regeneratePlan(db, { planId, seed: 77 });
    if (!again.ok) throw new Error(again.error.code);
    expect(await loadShoppingList(db, planId)).toEqual([]);
    const moved = await loadShoppingList(db, again.planId);
    expect(moved.find((i) => i.id === first!.id)?.checked).toBe(true);
    expect(moved.find((i) => i.id === manualId)?.label).toBe("Pelene");
    const needed = moved.filter((i) => !i.noLongerNeeded && i.source === "plan");
    expect(amounts(needed)).toEqual(amounts(buildShoppingList(again.items, RECIPES, CATALOG)));
    expect((await loadWeekShoppingList(db, babyId, WEEK))?.planId).toBe(again.planId);
  });

  it("only manual items and lines no longer needed can be removed", async () => {
    const { planId } = await newPlan();
    const [needed] = await loadShoppingList(db, planId);
    const manualId = await addManualShoppingItem(db, planId, { label: "Maramice" });
    expect(await deleteShoppingItem(db, needed!.id)).toBe(false);
    expect(await deleteShoppingItem(db, manualId)).toBe(true);

    await setAllStatuses(planId, "skipped");
    const [gone] = await syncShoppingList(db, planId);
    expect(gone!.noLongerNeeded).toBe(true);
    expect(await deleteShoppingItem(db, gone!.id)).toBe(true);
    expect((await loadShoppingList(db, planId)).map((i) => i.id)).not.toContain(gone!.id);
  });

  it("the screen gets names, rounded amounts and store order; no plan, no list", async () => {
    const { planId, babyId } = await newPlan();
    await addManualShoppingItem(db, planId, { label: "Pelene" });
    const list = (await loadWeekShoppingList(db, babyId, WEEK))!;
    const stored = await loadShoppingList(db, planId);
    expect(list.items).toHaveLength(stored.length);

    const order = DEFAULT_PLANNER_CONFIG.shoppingCategoryOrder;
    const rank = list.items.map((i) => order.indexOf(i.category));
    expect(rank).toEqual([...rank].sort((a, b) => a - b));
    for (const row of list.items.filter((i) => i.source === "plan")) {
      const item = stored.find((i) => i.id === row.id)!;
      expect(row.name).toBe(CATALOG.get(item.ingredient!)!.nameSr);
      expect(row.displayAmount).toBe(
        item.amount === null ? null : roundForDisplay(item.amount, item.unit!),
      );
    }
    expect(list.items.find((i) => i.source === "manual")).toMatchObject({
      name: "Pelene",
      category: "other",
      displayAmount: null,
    });

    const { babyId: noPlan } = await createFamily(db);
    expect(await loadWeekShoppingList(db, noPlan, WEEK)).toBeNull();
  });
});
