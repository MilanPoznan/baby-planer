import { describe, expect, it } from "vitest";
import { FIXTURE_INGREDIENTS, recipe } from "./__fixtures__/catalog";
import { DEFAULT_CONFIG } from "./config";
import { buildCatalog, deriveRecipeFacts } from "./derive";

const catalog = buildCatalog(FIXTURE_INGREDIENTS);
const uses = (...slugs: string[]) =>
  slugs.map((slug) => ({ ingredient: slug, amount: 1, unit: "g" as const }));

describe("deriveRecipeFacts — allergens", () => {
  it("derives milk from yogurt (prototype bug d11: muffins without the milk label)", () => {
    const muffins = recipe({
      slug: "mafini",
      ingredients: uses("banana", "ovsene-pahuljice", "jaja", "jogurt"),
    });
    expect(deriveRecipeFacts(muffins, catalog).allergens).toEqual(["egg", "milk", "gluten"]);
  });

  it("returns allergens in canonical order without duplicates", () => {
    const r = recipe({ slug: "r", ingredients: uses("jogurt", "losos", "jaja", "jogurt") });
    expect(deriveRecipeFacts(r, catalog).allergens).toEqual(["egg", "milk", "fish"]);
  });

  it("returns an empty list for an allergen-free recipe", () => {
    const r = recipe({ slug: "r", ingredients: uses("banana", "jabuka") });
    expect(deriveRecipeFacts(r, catalog).allergens).toEqual([]);
  });

  it("keeps traces separate and drops traces that are real allergens", () => {
    const pasta = recipe({ slug: "p", ingredients: uses("testenina", "spanac") });
    expect(deriveRecipeFacts(pasta, catalog).mayContain).toEqual(["egg"]);
    const pastaWithEgg = recipe({ slug: "p2", ingredients: uses("testenina", "jaja") });
    expect(deriveRecipeFacts(pastaWithEgg, catalog).mayContain).toEqual([]);
  });
});

describe("deriveRecipeFacts — iron (strict definition, §5.2)", () => {
  it("one strong source is enough", () => {
    expect(
      deriveRecipeFacts(recipe({ slug: "r", ingredients: uses("junetina", "paprika") }), catalog)
        .ironRich,
    ).toBe(true);
  });

  it("two distinct moderate sources are enough", () => {
    expect(
      deriveRecipeFacts(recipe({ slug: "r", ingredients: uses("jaja", "spanac") }), catalog)
        .ironRich,
    ).toBe(true);
  });

  it("one moderate source is not enough, even if listed twice", () => {
    expect(
      deriveRecipeFacts(
        recipe({ slug: "r", ingredients: uses("ovsene-pahuljice", "banana") }),
        catalog,
      ).ironRich,
    ).toBe(false);
    expect(
      deriveRecipeFacts(recipe({ slug: "r", ingredients: uses("jaja", "jaja") }), catalog).ironRich,
    ).toBe(false);
  });

  it("thresholds come from config", () => {
    const loose = { ...DEFAULT_CONFIG, ironRich: { minStrong: 1, minModerate: 1 } };
    expect(
      deriveRecipeFacts(recipe({ slug: "r", ingredients: uses("jaja", "banana") }), catalog, loose)
        .ironRich,
    ).toBe(true);
  });
});

describe("deriveRecipeFacts — other facts and tags", () => {
  it("derives omega3, calcium, vitamin C, choking hazard, min age and blocked ingredients", () => {
    const r = recipe({
      slug: "r",
      ingredients: uses("losos", "jogurt", "paprika", "jabuka", "med", "so"),
    });
    const facts = deriveRecipeFacts(r, catalog);
    expect(facts).toMatchObject({
      omega3: true,
      calciumRich: true,
      vitaminC: true,
      chokingHazard: true,
      minAgeMonths: 12,
      blockedIngredients: ["so"],
    });
  });

  it("all false / zero for plain ingredients", () => {
    const facts = deriveRecipeFacts(
      recipe({ slug: "r", ingredients: uses("banana", "ulje") }),
      catalog,
    );
    expect(facts).toMatchObject({
      ironRich: false,
      omega3: false,
      calciumRich: false,
      vitaminC: false,
      chokingHazard: false,
      minAgeMonths: 0,
      blockedIngredients: [],
    });
  });

  it("quick means prep time <= 15 minutes", () => {
    expect(
      deriveRecipeFacts(
        recipe({ slug: "r", prepMinutes: 15, ingredients: uses("banana") }),
        catalog,
      ).quick,
    ).toBe(true);
    expect(
      deriveRecipeFacts(
        recipe({ slug: "r", prepMinutes: 16, ingredients: uses("banana") }),
        catalog,
      ).quick,
    ).toBe(false);
  });

  it("lists derived and author-chosen tags in canonical order", () => {
    const r = recipe({
      slug: "r",
      prepMinutes: 10,
      fingerFood: true,
      freezable: true,
      ingredients: uses("junetina", "losos", "jogurt"),
    });
    expect(deriveRecipeFacts(r, catalog).tags).toEqual([
      "iron_rich",
      "omega3",
      "calcium_rich",
      "quick",
      "finger_food",
      "freezable",
    ]);
  });

  it("has no tags when nothing applies", () => {
    const r = recipe({ slug: "r", prepMinutes: 30, ingredients: uses("banana") });
    expect(deriveRecipeFacts(r, catalog).tags).toEqual([]);
  });

  it("throws on an ingredient missing from the catalog", () => {
    const r = recipe({ slug: "r", ingredients: uses("banana", "zmajevo-voce") });
    expect(() => deriveRecipeFacts(r, catalog)).toThrow(/unknown ingredient "zmajevo-voce"/);
  });
});
