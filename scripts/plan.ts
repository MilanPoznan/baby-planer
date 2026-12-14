/**
 * Weekly plan from the command line (dev tool, BUSINESS_LOGIC §4, §10).
 *
 *   pnpm plan                          test profile: 14 months, avoids peanut, everything else introduced
 *   pnpm plan --seed=7 --list          another plan + shopping list
 *   pnpm plan --explain                full score breakdown
 *   pnpm plan --swap=2-lunch           swap Wednesday's lunch
 *   pnpm plan --lock=0-lunch:teleci-gulas-sa-krompirom
 *   pnpm plan --unknown=egg,fish       egg and fish not introduced yet
 *   pnpm plan --avoid=peanut,milk --exclude=tofu --paused
 *   pnpm plan --loved=slug1,slug2 --refused=slug3
 *   pnpm plan --week-start=2026-12-07 --baby-age=16
 *   pnpm plan --meat=3                 meals with meat per week (default 5, 0 = no goal)
 */
import type { FeedbackEntry, PlannerInput } from "@/domain/context";
import { addDays, dayOfWeek, type LocalDate } from "@/domain/dates";
import { DEFAULT_PLANNER_CONFIG } from "@/domain/config";
import { buildCatalog, deriveRecipeFacts } from "@/domain/derive";
import {
  ALLERGENS,
  RATINGS,
  SLOTS,
  type Allergen,
  type AllergenStatus,
  type Slot,
} from "@/domain/enums";
import { explainPlan, generatePlan, swapSlot } from "@/domain/planner";
import type { SlotDiagnosis } from "@/domain/rules";
import type { ScoreLine, ScoreRule } from "@/domain/score";
import { buildShoppingList } from "@/domain/shopping";
import { stageForAgeMonths } from "@/domain/stages";
import { messages } from "@/i18n";
import { formatAmount } from "@/i18n/format";
import { loadSeed } from "@/seed/load";

const L = messages.labels;
const P = messages.planner;

const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, "").split("=");
    return [key as string, value ?? "true"];
  }),
);
const list = (key: string, fallback = "") =>
  (args.get(key) ?? fallback)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

function nextMonday(): LocalDate {
  const today = new Date().toISOString().slice(0, 10);
  return addDays(today, (7 - dayOfWeek(today)) % 7);
}

function parseAllergens(key: string, fallback = ""): Allergen[] {
  const values = list(key, fallback);
  for (const v of values) {
    if (!ALLERGENS.includes(v as Allergen))
      fail(`Nepoznat alergen "${v}". Moguće: ${ALLERGENS.join(", ")}`);
  }
  return values as Allergen[];
}

function parseSlotRef(ref: string): { day: number; slot: Slot } {
  const [dayText, slot] = ref.split("-");
  const day = Number(dayText);
  if (!(day >= 0 && day <= 6) || !SLOTS.includes(slot as Slot)) {
    fail(`Neispravno mesto "${ref}". Primer: 2-lunch (dan 0–6, obrok: ${SLOTS.join(", ")})`);
  }
  return { day, slot: slot as Slot };
}

// ── Input
const seed = Number(args.get("seed") ?? 1);
const ageMonths = Number(args.get("baby-age") ?? 14);
const weekStart = args.get("week-start") ?? nextMonday();
const stage =
  stageForAgeMonths(ageMonths) ?? fail(`Uzrast ${ageMonths} meseci nije podržan (6–35).`);

const avoid = parseAllergens("avoid", "peanut");
const unknown = parseAllergens("unknown");
const allergenStatus = Object.fromEntries(
  ALLERGENS.map((a): [Allergen, AllergenStatus] => [
    a,
    avoid.includes(a) ? "avoid" : unknown.includes(a) ? "unknown" : "introduced_ok",
  ]),
);

const meat = Number(args.get("meat") ?? DEFAULT_PLANNER_CONFIG.meatMealsPerWeekMin);
if (!(Number.isInteger(meat) && meat >= 0 && meat <= 14)) fail(`--meat mora biti ceo broj 0–14.`);

const feedback: FeedbackEntry[] = RATINGS.flatMap((rating) =>
  list(rating).map((recipe) => ({ recipe, rating, givenOn: addDays(weekStart, -1) })),
);

const { ingredients, recipes } = loadSeed();
const catalog = buildCatalog(ingredients);
const bySlug = new Map(recipes.map((r) => [r.slug, r]));

const input: PlannerInput = {
  recipes,
  catalog,
  stage,
  ageMonths,
  weekStart,
  seed,
  allergenStatus,
  allergenIntroductionPaused: args.has("paused"),
  excludedIngredients: list("exclude"),
  feedback,
  config: { ...DEFAULT_PLANNER_CONFIG, meatMealsPerWeekMin: meat },
  locked: list("lock").map((entry) => {
    const [ref, recipe] = entry.split(":");
    if (!recipe || !bySlug.has(recipe)) fail(`Nepoznat recept u --lock: "${recipe}"`);
    return { ...parseSlotRef(ref as string), recipe: recipe as string };
  }),
};

// ── Output helpers
const num = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
const dateLabel = (day: number) => {
  const [, month, dayOfMonth] = addDays(weekStart, day).split("-");
  return `${L.days[day]} ${dayOfMonth}.${month}.`;
};
const allergenList = (items: readonly Allergen[]) =>
  items.map((a) => L.allergens[a]).join(", ") || "—";

function printDiagnosis(d: SlotDiagnosis) {
  const reasons = Object.entries(d.excludedBy)
    .sort((a, b) => b[1] - a[1])
    .map(([rule, n]) => `${n}× ${P.rules[rule as keyof typeof P.rules]}`)
    .join("; ");
  console.log(
    `  ${dateLabel(d.day)} — ${L.slots[d.slot]}: od ${d.considered} recepata nijedan ne može (${reasons})`,
  );
}

const AT_MOST: readonly ScoreRule[] = ["main_overuse", "ingredient_overuse", "rice_limit"];
function goalLine(line: ScoreLine) {
  const op = line.rule === "fish_target" ? "=" : AT_MOST.includes(line.rule) ? "≤" : "≥";
  const mark = line.met ? "✓" : "✗";
  return `  ${mark} ${P.goals[line.rule]}: ${num(line.actual)} (cilj ${op} ${line.target})`;
}

// ── Generate (and optionally swap)
const result = generatePlan(input);
for (const w of result.warnings) {
  console.log(
    `! ${P.warnings[w.code]}: ${dateLabel(w.day)} ${L.slots[w.slot]} (${P.rules[w.rule]})`,
  );
}
if (!result.ok) {
  console.log(`\n✗ ${P.errors[result.error.code]}`);
  if (result.error.code === "NOT_ENOUGH_RECIPES") result.error.slots.forEach(printDiagnosis);
  process.exit(1);
}

let items = result.items;
let swapNote = "";
if (args.has("swap")) {
  const { day, slot } = parseSlotRef(args.get("swap") as string);
  const swap = swapSlot(input, items, day, slot, seed + 1);
  if (!swap.ok) {
    console.log(`\n✗ ${P.errors.NO_ALTERNATIVE}`);
    printDiagnosis(swap.error.diagnosis);
    process.exit(1);
  }
  items = swap.items;
  const kept =
    swap.worsened.length === 0
      ? "svi ciljevi ostaju ispunjeni"
      : `pogoršano: ${swap.worsened.map((r) => P.goals[r]).join(", ")}`;
  swapNote =
    `Zamena — ${dateLabel(day)} ${L.slots[slot]}: ${bySlug.get(swap.previous)?.name} → ` +
    `${bySlug.get(swap.next)?.name} (ocena ${num(swap.scoreBefore)} → ${num(swap.scoreAfter)}; ${kept})`;
}
const explanation = explainPlan(input, items);

// ── Print plan
console.log(`\nBEBA PLANER — nedeljni plan od ${dateLabel(0)} ${weekStart.slice(0, 4)}.`);
console.log(
  `Beba: ${ageMonths} meseci (${L.stages[stage]}) · meso ${meat}× nedeljno · seed ${seed}`,
);
console.log(
  `Izbegava: ${allergenList(avoid)} · Još neuvedeni: ${allergenList(unknown)}` +
    ` · Isključeno: ${list("exclude").join(", ") || "—"}${input.allergenIntroductionPaused ? " · uvođenje pauzirano" : ""}`,
);
if (swapNote) console.log(swapNote);

const newByDay = new Map(explanation.newAllergens.map((n) => [n.firstDay, n.allergen]));
for (let day = 0; day < 7; day++) {
  console.log(`\n${dateLabel(day).toUpperCase()}`);
  for (const item of items.filter((i) => i.day === day)) {
    const recipe = bySlug.get(item.recipe)!;
    const facts = [`${recipe.prepMinutes} min`, ...(item.locked ? ["zaključano"] : [])];
    const recipeFacts = deriveRecipeFacts(recipe, catalog);
    const tags = [
      recipeFacts.ironRich ? "gvožđe" : "",
      recipe.main === "fish" ? "riba" : "",
      ...recipeFacts.allergens
        .filter((a) => unknown.includes(a))
        .map((a) => `novo: ${L.allergens[a]}`),
    ].filter(Boolean);
    console.log(
      `  ${L.slots[item.slot].padEnd(17)} ${recipe.name.padEnd(48)} ${facts.join(" · ").padEnd(8)} ${tags.join(" ")}`.trimEnd(),
    );
  }
  const intro = newByDay.get(day);
  if (intro) console.log(`  ⚑ Prvi put: ${L.allergens[intro]} (prati reakciju tokom dana)`);
}

const goals = explanation.score.lines.filter((l) => l.met !== null);
const met = goals.filter((l) => l.met).length;
console.log(`\nCILJEVI NEDELJE (${met}/${goals.length} ispunjeno)`);
goals.forEach((l) => console.log(goalLine(l)));
console.log(`\nAlergeni ove nedelje: ${allergenList(explanation.allergens)}`);
console.log(
  `Ocena: ${num(explanation.score.total)} (najbolji od ${DEFAULT_PLANNER_CONFIG.attempts} pokušaja, pa lokalno poboljšan)`,
);

if (args.has("explain")) {
  console.log("\nOCENA PO PRAVILIMA");
  for (const line of explanation.score.lines) {
    console.log(`  ${num(line.points).padStart(7)}  ${P.goals[line.rule]} (${num(line.actual)})`);
  }
}

if (args.has("list")) {
  const lines = buildShoppingList(items, bySlug, catalog);
  console.log(`\nLISTA ZA KUPOVINU (${lines.length} stavki)`);
  let category = "";
  for (const line of lines) {
    if (line.category !== category) {
      category = line.category;
      console.log(`\n${L.categories[line.category].toUpperCase()}`);
    }
    const name = catalog.get(line.ingredient)?.nameSr;
    const amount = formatAmount(line.displayAmount, line.unit);
    console.log(`  [ ] ${name}: ${amount}`);
  }
}
console.log(
  "\n⚠ Recepti čekaju pregled pedijatra/nutricioniste. Aplikacija nije medicinski savet.\n",
);
