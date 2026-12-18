import { addDays, type LocalDate } from "@/domain/dates";
import type { Unit } from "@/domain/enums";
import type { Rule, SlotDiagnosis } from "@/domain/rules";
import { goalComparison, type ScoreLine } from "@/domain/score";
import { sr } from "./sr";

/** Serbian plural forms of a unit: [one, few (2–4 and fractions), many]. */
const UNIT_FORMS: Record<Unit, readonly [string, string, string]> = {
  g: ["g", "g", "g"],
  ml: ["ml", "ml", "ml"],
  pcs: ["kom", "kom", "kom"],
  tbsp: ["kašika", "kašike", "kašika"],
  tsp: ["kašičica", "kašičice", "kašičica"],
  pinch: ["prstohvat", "prstohvata", "prstohvata"],
  slice: ["kriška", "kriške", "kriški"],
};

function pluralIndex(amount: number): 0 | 1 | 2 {
  if (!Number.isInteger(amount)) return 1; // "1,5 kašike"
  const mod10 = amount % 10;
  const mod100 = amount % 100;
  if (mod10 === 1 && mod100 !== 11) return 0;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 1;
  return 2;
}

/** The plural form for a count: [one, few, many] ("1 porciju", "2 porcije", "5 porcija"). */
export function plural(count: number, forms: readonly [string, string, string]): string {
  return forms[pluralIndex(count)];
}

/** At most two decimals, decimal comma: 2.5 → "2,5". */
export function formatNumber(value: number): string {
  return String(Math.round(value * 100) / 100).replace(".", ",");
}

/** "1,5 kom", "2 kašike", "5 kriški"; null amount (a pinch) → "po ukusu". */
export function formatAmount(amount: number | null, unit: Unit): string {
  if (amount === null) return sr.labels.toTaste;
  return `${formatNumber(amount)} ${plural(amount, UNIT_FORMS[unit])}`;
}

/** "14.12." */
export function formatShortDate(date: LocalDate): string {
  const [, month, day] = date.split("-");
  return `${day}.${month}.`;
}

/** Day of a planned week: "Sreda 16.12." (day 0 = Monday). */
export function formatWeekDay(weekStart: LocalDate, day: number): string {
  return `${sr.labels.days[day]} ${formatShortDate(addDays(weekStart, day))}`;
}

/** A weekly goal: label and "4 (cilj ≥ 5)". */
export function formatGoal(line: ScoreLine): { label: string; value: string } {
  return {
    label: sr.planner.goals[line.rule],
    value: sr.plan.goalValue(
      formatNumber(line.actual),
      sr.plan.goalComparison[goalComparison(line.rule)],
      formatNumber(line.target ?? 0),
    ),
  };
}

/** Why a slot could not be filled: "Sreda 16.12. — Ručak: od 40 recepata nijedan … (12× …)". */
export function formatSlotDiagnosis(diagnosis: SlotDiagnosis, weekStart: LocalDate): string {
  const reasons = (Object.entries(diagnosis.excludedBy) as [Rule, number][])
    .sort((a, b) => b[1] - a[1])
    .map(([rule, count]) => `${count}× ${sr.planner.rules[rule]}`)
    .join("; ");
  return sr.plan.diagnosis(
    `${formatWeekDay(weekStart, diagnosis.day)} — ${sr.labels.slots[diagnosis.slot]}`,
    diagnosis.considered,
    reasons,
  );
}
