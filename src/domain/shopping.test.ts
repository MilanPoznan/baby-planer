import { describe, expect, it } from "vitest";
import { FIXTURE_INGREDIENTS, ingredient, recipe } from "./__fixtures__/catalog";
import { buildCatalog } from "./derive";
import {
  buildShoppingList,
  mergeShoppingList,
  roundForDisplay,
  type ShoppingItem,
} from "./shopping";

const catalog = buildCatalog([
  ...FIXTURE_INGREDIENTS,
  ingredient({
    slug: "tikvica",
    category: "vegetable",
    defaultUnit: "g",
    unitFactors: { pcs: 200 },
  }),
]);
const recipes = new Map(
  [
    recipe({
      slug: "kasa",
      ingredients: [
        { ingredient: "ovsene-pahuljice", amount: 40, unit: "g" },
        { ingredient: "banana", amount: 1, unit: "pcs" },
        { ingredient: "cimet", amount: 1, unit: "pinch" },
        { ingredient: "ulje", amount: 1, unit: "tsp" },
      ],
    }),
    recipe({
      slug: "kasa-2",
      ingredients: [
        { ingredient: "ovsene-pahuljice", amount: 30, unit: "g" },
        { ingredient: "banana", amount: 0.5, unit: "pcs" },
        { ingredient: "cimet", amount: 1, unit: "pinch" },
        { ingredient: "ulje", amount: 1, unit: "tbsp" },
      ],
    }),
    recipe({
      slug: "povrce",
      ingredients: [
        { ingredient: "tikvica", amount: 0.5, unit: "pcs" },
        { ingredient: "tikvica", amount: 60, unit: "g" },
        { ingredient: "banana", amount: 100, unit: "g" }, // no known conversion → separate line
      ],
    }),
    recipe({ slug: "bad", ingredients: [{ ingredient: "zmajevo-voce", amount: 1, unit: "pcs" }] }),
  ].map((r) => [r.slug, r]),
);

describe("buildShoppingList", () => {
  const list = buildShoppingList(
    [
      { recipe: "kasa" },
      { recipe: "kasa-2", status: "cooked" },
      { recipe: "povrce", status: "planned" },
    ],
    recipes,
    catalog,
  );
  const line = (key: string) => list.find((l) => l.key === key);

  it("sums by catalog ingredient in the default unit (universal spoons, ingredient factors)", () => {
    expect(line("ovsene-pahuljice|g")).toMatchObject({ amount: 70, displayAmount: 70 });
    expect(line("ulje|ml")).toMatchObject({ amount: 20, displayAmount: 20 }); // 1 tsp + 1 tbsp
    expect(line("tikvica|g")).toMatchObject({ amount: 160, displayAmount: 160 }); // ½ pcs × 200 g + 60 g
    expect(line("banana|pcs")).toMatchObject({ amount: 1.5, displayAmount: 1.5 });
  });

  it("keeps unconvertible amounts as a separate line, never guessed", () => {
    expect(line("banana|g")).toMatchObject({ amount: 100, unit: "g" });
  });

  it("lists a pinch without an amount", () => {
    expect(line("cimet|pinch")).toMatchObject({ amount: null, displayAmount: null, unit: "pinch" });
  });

  it("groups by category in store order, then by name, then unit", () => {
    expect(list.map((l) => l.key)).toEqual([
      "tikvica|g",
      "banana|g",
      "banana|pcs",
      "ovsene-pahuljice|g",
      "cimet|pinch",
      "ulje|ml",
    ]);
  });

  it("skips skipped slots and counts each slot as one cooking", () => {
    const twice = buildShoppingList(
      [{ recipe: "kasa" }, { recipe: "kasa" }, { recipe: "kasa-2", status: "skipped" }],
      recipes,
      catalog,
    );
    expect(twice.find((l) => l.key === "ovsene-pahuljice|g")?.amount).toBe(80);
  });

  it("uses a custom category order when given", () => {
    const keys = buildShoppingList([{ recipe: "povrce" }], recipes, catalog, [
      "fruit",
      "vegetable",
    ]).map((l) => l.key);
    expect(keys).toEqual(["banana|g", "tikvica|g"]);
  });

  it("throws on unknown recipes or ingredients (caller error)", () => {
    expect(() => buildShoppingList([{ recipe: "nope" }], recipes, catalog)).toThrow(
      /Unknown recipe/,
    );
    expect(() => buildShoppingList([{ recipe: "bad" }], recipes, catalog)).toThrow(
      /Unknown ingredient/,
    );
  });
});

describe("roundForDisplay", () => {
  it.each([
    [0.3, "pcs", 0.5],
    [1.5, "pcs", 1.5],
    [1.2, "slice", 2],
    [1.25, "tbsp", 1.5],
    [101, "g", 105],
    [11, "ml", 20],
    [0.1 + 0.2, "pcs", 0.5],
    [15.000000000000002, "g", 15], // float noise does not add a step
  ] as const)("%d %s → %d", (amount, unit, expected) => {
    expect(roundForDisplay(amount, unit)).toBe(expected);
  });
});

describe("mergeShoppingList", () => {
  const fresh = buildShoppingList([{ recipe: "kasa" }], recipes, catalog);
  const item = (key: string, extra: Partial<ShoppingItem> = {}): ShoppingItem => ({
    key,
    ingredient: key.split("|")[0] ?? null,
    label: null,
    category: "other",
    amount: 1,
    unit: "g",
    checked: false,
    source: "plan",
    noLongerNeeded: false,
    ...extra,
  });

  it("keeps checked marks and manual items; flags lines no longer in the plan", () => {
    const manual = item("manual-1", {
      ingredient: null,
      label: "Pelene",
      source: "manual",
      unit: null,
      amount: null,
    });
    const merged = mergeShoppingList(
      [
        item("banana|pcs", { checked: true, amount: 3 }),
        item("tikvica|g", { checked: true }),
        manual,
      ],
      fresh,
    );
    expect(merged.find((i) => i.key === "banana|pcs")).toMatchObject({
      checked: true,
      amount: 1,
      noLongerNeeded: false,
    });
    expect(merged.find((i) => i.key === "ovsene-pahuljice|g")).toMatchObject({
      checked: false,
      source: "plan",
    });
    expect(merged.find((i) => i.key === "tikvica|g")).toMatchObject({
      checked: true,
      noLongerNeeded: true,
    });
    expect(merged.at(-1)).toEqual(manual);
    expect(merged).toHaveLength(fresh.length + 2);
  });
});
