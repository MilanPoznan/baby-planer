import { z } from "zod";
import { fullMonthsBetween, parseLocalDate, type LocalDate } from "@/domain/dates";
import { ALLERGEN_STATUSES, ALLERGENS, type Allergen, type AllergenStatus } from "@/domain/enums";

/**
 * Validation of the sign-in, setup and invitation forms. Server actions call these; the UI shows
 * the message for each error key from i18n (`sr.forms.errors`).
 */

export const MAX_NAME_LENGTH = 60;
/** Oldest birth date accepted at setup. The planner's stages cover 6–36 months. */
export const MAX_BABY_AGE_MONTHS = 48;

export const FIELD_ERRORS = ["required", "too_long", "invalid_email", "invalid_date"] as const;
export type FieldError = (typeof FIELD_ERRORS)[number];

export type FormResult<T, K extends string> =
  { ok: true; data: T } | { ok: false; errors: Partial<Record<K, FieldError>> };

/** A text field of a submitted form ("" when missing or a file). */
export function formText(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

const name = z.string().trim().min(1, "required").max(MAX_NAME_LENGTH, "too_long");

export function parseEmail(value: string): FormResult<string, "email"> {
  const result = z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "required")
    .pipe(z.email("invalid_email").max(254, "invalid_email"))
    .safeParse(value);
  return toResult(result, "email");
}

export function parseDisplayName(value: string): FormResult<string, "displayName"> {
  return toResult(name.safeParse(value), "displayName");
}

/** A shopping item added by hand ("Pelene"): same length limit as names. */
export function parseShoppingLabel(value: string): FormResult<string, "label"> {
  return toResult(name.safeParse(value), "label");
}

export type SetupField = "householdName" | "displayName" | "babyName" | "birthDate";
export type SetupInput = Record<SetupField, string>;

/** First visit: the household, the parent's own name and the baby. */
export function parseSetupForm(
  values: SetupInput,
  today: LocalDate,
): FormResult<SetupInput, SetupField> {
  const schema = z.object({
    householdName: name,
    displayName: name,
    babyName: name,
    birthDate: z
      .string()
      .trim()
      .min(1, "required")
      .pipe(z.iso.date("invalid_date"))
      .refine(
        (date) =>
          isCalendarDay(date) &&
          date <= today &&
          fullMonthsBetween(date, today) < MAX_BABY_AGE_MONTHS,
        "invalid_date",
      ),
  });
  return toResult(schema.safeParse(values));
}

/**
 * The allergen screen: one status per allergen (form fields named after the allergen).
 * Null when any field is missing or unknown: the form always sends all of them.
 */
export function parseAllergenForm(form: FormData): Record<Allergen, AllergenStatus> | null {
  const status = z.enum(ALLERGEN_STATUSES);
  const result: Partial<Record<Allergen, AllergenStatus>> = {};
  for (const allergen of ALLERGENS) {
    const parsed = status.safeParse(formText(form, allergen));
    if (!parsed.success) return null;
    result[allergen] = parsed.data;
  }
  return result as Record<Allergen, AllergenStatus>;
}

/** `z.iso.date()` checks the shape only: "2025-02-30" passes it. */
function isCalendarDay(date: string): boolean {
  try {
    parseLocalDate(date);
    return true;
  } catch {
    return false;
  }
}

function toResult<T, K extends string>(
  result: z.ZodSafeParseResult<T>,
  field?: K,
): FormResult<T, K> {
  if (result.success) return { ok: true, data: result.data };
  const errors: Partial<Record<K, FieldError>> = {};
  for (const issue of result.error.issues) {
    const key = (field ?? String(issue.path[0])) as K;
    const message = issue.message as FieldError;
    errors[key] ??= FIELD_ERRORS.includes(message) ? message : "required";
  }
  return { ok: false, errors };
}
