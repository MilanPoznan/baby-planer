import { describe, expect, it } from "vitest";
import { ALLERGENS } from "@/domain/enums";
import {
  formText,
  parseAllergenForm,
  parseDisplayName,
  parseEmail,
  parseSetupForm,
  parseShoppingLabel,
  type SetupInput,
} from "./forms";

const TODAY = "2026-12-14";
const VALID: SetupInput = {
  householdName: "  Porodica Poznan ",
  displayName: "Milan",
  babyName: "Beba",
  birthDate: "2025-10-01",
};

describe("forms", () => {
  it("reads text fields and ignores missing ones", () => {
    const form = new FormData();
    form.set("email", "a@b.rs");
    expect(formText(form, "email")).toBe("a@b.rs");
    expect(formText(form, "missing")).toBe("");
  });

  it("accepts an email address, trimmed and in lower case", () => {
    expect(parseEmail("  Ana@Primer.RS ")).toEqual({ ok: true, data: "ana@primer.rs" });
    expect(parseEmail("")).toEqual({ ok: false, errors: { email: "required" } });
    expect(parseEmail("ana@")).toEqual({ ok: false, errors: { email: "invalid_email" } });
  });

  it("a display name is required and short", () => {
    expect(parseDisplayName(" Ana ")).toEqual({ ok: true, data: "Ana" });
    expect(parseDisplayName("   ")).toEqual({ ok: false, errors: { displayName: "required" } });
    expect(parseDisplayName("x".repeat(61))).toEqual({
      ok: false,
      errors: { displayName: "too_long" },
    });
  });

  it("setup: names are trimmed, every field is checked", () => {
    expect(parseSetupForm(VALID, TODAY)).toEqual({
      ok: true,
      data: { ...VALID, householdName: "Porodica Poznan" },
    });
    expect(
      parseSetupForm({ householdName: "", displayName: "", babyName: "", birthDate: "" }, TODAY),
    ).toEqual({
      ok: false,
      errors: {
        householdName: "required",
        displayName: "required",
        babyName: "required",
        birthDate: "required",
      },
    });
  });

  it("setup: the birth date is a real past date, at most 4 years ago", () => {
    const birth = (birthDate: string) => parseSetupForm({ ...VALID, birthDate }, TODAY);
    expect(birth("2026-12-14").ok).toBe(true); // born today
    expect(birth("2022-12-15").ok).toBe(true); // 47 months
    for (const bad of ["2026-12-15", "2022-12-14", "2025-02-30", "1.10.2025", "danas"]) {
      expect(birth(bad)).toEqual({ ok: false, errors: { birthDate: "invalid_date" } });
    }
  });
});

describe("allergen form", () => {
  const form = (overrides: Record<string, string> = {}) => {
    const data = new FormData();
    for (const allergen of ALLERGENS) data.set(allergen, "introduced_ok");
    for (const [key, value] of Object.entries(overrides)) data.set(key, value);
    return data;
  };

  it("reads one status per allergen", () => {
    expect(parseAllergenForm(form({ peanut: "avoid", fish: "unknown" }))).toMatchObject({
      egg: "introduced_ok",
      peanut: "avoid",
      fish: "unknown",
    });
  });

  it("refuses a missing or made-up status (the form always sends all of them)", () => {
    const missing = form();
    missing.delete("milk");
    expect(parseAllergenForm(missing)).toBeNull();
    expect(parseAllergenForm(form({ egg: "maybe" }))).toBeNull();
  });
});

describe("local date", () => {
  it("is the date in the household's time zone, not the server's", async () => {
    const { localDateIn } = await import("./local-date");
    const lateEvening = new Date("2026-12-14T23:30:00Z"); // 00:30 on the 15th in Belgrade
    expect(localDateIn(lateEvening, "Europe/Belgrade")).toBe("2026-12-15");
    expect(localDateIn(lateEvening, "UTC")).toBe("2026-12-14");
  });
});

describe("parseShoppingLabel", () => {
  it("trims, and refuses empty or too long text", () => {
    expect(parseShoppingLabel("  Pelene ")).toEqual({ ok: true, data: "Pelene" });
    expect(parseShoppingLabel(" ")).toEqual({ ok: false, errors: { label: "required" } });
    expect(parseShoppingLabel("x".repeat(61))).toEqual({
      ok: false,
      errors: { label: "too_long" },
    });
  });
});
