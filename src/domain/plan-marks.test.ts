import { describe, expect, it } from "vitest";
import { markPlanAllergens } from "./plan-marks";

describe("markPlanAllergens", () => {
  it("marks unknown allergens as new and finds the first day each is offered", () => {
    const marks = markPlanAllergens(
      [
        { day: 0, allergens: ["milk", "gluten"] },
        { day: 1, allergens: ["egg", "milk"] },
        { day: 3, allergens: ["egg"] },
        { day: 4, allergens: [] },
      ],
      { milk: "introduced_ok", gluten: "introduced_ok" },
    );
    expect(marks.meals.map((m) => m.newAllergens)).toEqual([[], ["egg"], ["egg"], []]);
    expect(marks.firstOffered).toEqual([{ allergen: "egg", day: 1 }]);
  });

  it("flags allergens marked avoid or reaction after the plan was made", () => {
    const marks = markPlanAllergens([{ day: 2, allergens: ["egg", "milk", "fish"] }], {
      egg: "reaction",
      milk: "introduced_ok",
      fish: "avoid",
    });
    expect(marks.meals).toEqual([{ newAllergens: [], blockedAllergens: ["egg", "fish"] }]);
    expect(marks.firstOffered).toEqual([]);
  });

  it("orders first offers by day, then canonical allergen order, whatever the meal order", () => {
    const marks = markPlanAllergens(
      [
        { day: 5, allergens: ["fish"] },
        { day: 2, allergens: ["sesame", "egg"] },
        { day: 0, allergens: ["fish"] },
      ],
      {},
    );
    expect(marks.firstOffered).toEqual([
      { allergen: "fish", day: 0 },
      { allergen: "egg", day: 2 },
      { allergen: "sesame", day: 2 },
    ]);
  });
});
