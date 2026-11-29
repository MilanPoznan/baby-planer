import { fullMonthsBetween, type LocalDate } from "./dates";
import { SLOTS, STAGES, type Slot, type StageKey } from "./enums";

/** BUSINESS_LOGIC §1. Texture/portion notes are content and need review. */
export interface StageConfig {
  key: StageKey;
  minMonths: number;
  maxMonths: number;
  status: "active" | "placeholder";
  slots: readonly Slot[];
  weekdayMaxPrepMinutes: number;
  snackWeekdayMaxPrepMinutes: number;
  snackRepeatMax: number;
  textureNote: string | null;
  portionNote: string | null;
}

const COMMON = {
  weekdayMaxPrepMinutes: 40,
  snackWeekdayMaxPrepMinutes: 15,
  snackRepeatMax: 2,
} as const;

export const STAGE_CONFIGS: Readonly<Record<StageKey, StageConfig>> = {
  under_12: {
    key: "under_12",
    minMonths: 6,
    maxMonths: 11,
    status: "placeholder",
    // To be defined later (split into 6–8 and 9–11 months, different rules).
    slots: [],
    ...COMMON,
    textureNote: null,
    portionNote: null,
  },
  "12_18": {
    key: "12_18",
    minMonths: 12,
    maxMonths: 17,
    status: "active",
    slots: SLOTS,
    ...COMMON,
    // needs review
    textureNote:
      "Mekana hrana isečena na male komade ili štapiće; okrugle namirnice (grožđe, borovnice, čeri paradajz) seći na četvrtine.",
    portionNote: "Porcija prema apetitu deteta: ponuditi, ne forsirati.",
  },
  "18_24": {
    key: "18_24",
    minMonths: 18,
    maxMonths: 23,
    status: "placeholder",
    slots: SLOTS, // same as 12_18 until defined otherwise
    ...COMMON,
    textureNote: null,
    portionNote: null,
  },
  "24_36": {
    key: "24_36",
    minMonths: 24,
    maxMonths: 35,
    status: "placeholder",
    slots: SLOTS,
    ...COMMON,
    textureNote: null,
    portionNote: null,
  },
};

/** Stage for an age in full months, or null when outside 6–35 months. */
export function stageForAgeMonths(months: number): StageKey | null {
  return (
    STAGES.find((key) => {
      const { minMonths, maxMonths } = STAGE_CONFIGS[key];
      return months >= minMonths && months <= maxMonths;
    }) ?? null
  );
}

export interface StageInput {
  birthDate: LocalDate;
  stageOverride?: StageKey | null;
}

export interface ResolvedStage {
  /** Age in full months on the first day of the plan (not "today"). */
  ageMonths: number;
  /** Stage computed from age; null when the child is younger than 6 or older than 35 months. */
  computed: StageKey | null;
  /** Stage the planner uses: a manual override wins over the computed one. */
  effective: StageKey | null;
}

export function resolveStage(baby: StageInput, planStart: LocalDate): ResolvedStage {
  const ageMonths = fullMonthsBetween(baby.birthDate, planStart);
  const computed = stageForAgeMonths(ageMonths);
  return { ageMonths, computed, effective: baby.stageOverride ?? computed };
}
