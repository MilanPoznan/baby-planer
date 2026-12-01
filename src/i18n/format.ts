import type { Unit } from "@/domain/enums";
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

/** "1,5 kom", "2 kašike", "5 kriški"; null amount (a pinch) → "po ukusu". */
export function formatAmount(amount: number | null, unit: Unit): string {
  if (amount === null) return sr.labels.toTaste;
  const number = String(Math.round(amount * 100) / 100).replace(".", ",");
  return `${number} ${UNIT_FORMS[unit][pluralIndex(amount)]}`;
}
