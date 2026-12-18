import { describe, expect, it } from "vitest";
import {
  formatAmount,
  formatGoal,
  formatNumber,
  formatShortDate,
  formatSlotDiagnosis,
  formatWeekDay,
  plural,
} from "./format";

describe("formatAmount", () => {
  it.each([
    [1, "tbsp", "1 kašika"],
    [2, "tbsp", "2 kašike"],
    [5, "tbsp", "5 kašika"],
    [1.5, "tbsp", "1,5 kašike"],
    [21, "slice", "21 kriška"],
    [12, "slice", "12 kriški"],
    [22, "tsp", "22 kašičice"],
    [0.25, "pcs", "0,25 kom"],
    [740, "g", "740 g"],
  ] as const)("%d %s → %s", (amount, unit, text) => {
    expect(formatAmount(amount, unit)).toBe(text);
  });

  it("a pinch has no amount", () => {
    expect(formatAmount(null, "pinch")).toBe("po ukusu");
  });
});

describe("dates, numbers and plurals", () => {
  it("formats days of a planned week and short dates", () => {
    expect(formatWeekDay("2026-12-14", 0)).toBe("Ponedeljak 14.12.");
    expect(formatWeekDay("2026-12-28", 6)).toBe("Nedelja 03.01.");
    expect(formatShortDate("2026-12-20")).toBe("20.12.");
  });

  it("rounds to two decimals with a decimal comma; picks the plural form", () => {
    expect(formatNumber(2.456)).toBe("2,46");
    expect(formatNumber(5)).toBe("5");
    const forms = ["porciju", "porcije", "porcija"] as const;
    expect([1, 2, 5, 21].map((n) => plural(n, forms))).toEqual([
      "porciju",
      "porcije",
      "porcija",
      "porciju",
    ]);
  });
});

describe("planner explanations", () => {
  it("shows a goal with how it is compared", () => {
    expect(formatGoal({ rule: "fish_target", points: 0, actual: 2, target: 2, met: true })).toEqual(
      {
        label: "Ribljih obroka",
        value: "2 (cilj = 2)",
      },
    );
    expect(
      formatGoal({ rule: "rice_limit", points: -1, actual: 4, target: 3, met: false }).value,
    ).toBe("4 (cilj ≤ 3)");
    expect(
      formatGoal({ rule: "iron_daily", points: 0, actual: 6.5, target: 7, met: false }).value,
    ).toBe("6,5 (cilj ≥ 7)");
  });

  it("explains an empty slot, the most common reason first", () => {
    expect(
      formatSlotDiagnosis(
        { day: 2, slot: "lunch", considered: 20, excludedBy: { allergen: 3, repeat: 12 } },
        "2026-12-14",
      ),
    ).toBe(
      "Sreda 16.12. — Ručak: od 20 recepata nijedan ne odgovara (12× već je u planu ove nedelje; 3× sadrži alergen koji se izbegava)",
    );
  });
});
