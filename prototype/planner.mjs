import { recipes, MEALS } from "./recipes.mjs";

export const DAYS = ["Ponedeljak", "Utorak", "Sreda", "Četvrtak", "Petak", "Subota", "Nedelja"];
const byId = new Map(recipes.map((r) => [r.id, r]));
export const getRecipe = (id) => byId.get(id);

// Deterministički RNG (da isti seed daje isti plan; oboje vidite isti plan)
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (arr, rnd) => {
  const a = [...arr];
  for (let k = a.length - 1; k > 0; k--) {
    const j = Math.floor(rnd() * (k + 1));
    [a[k], a[j]] = [a[j], a[k]];
  }
  return a;
};

/**
 * opts:
 *  seed                - broj; menja plan
 *  excludeAllergens    - npr. ["kikiriki","orasi"]
 *  excludeIngredients  - npr. ["losos","tofu"] (podstring imena sastojka)
 *  maxPrepWeekday      - max minuta pripreme radnim danima (pon-pet), default 40
 *  fishPerWeek         - ciljani broj riblјih obroka, default 2
 *  locked              - { "0-rucak": "r01" }  (dan-index-obrok → recept koji se ne menja)
 */
export function allowed(r, opts) {
  const ex = opts.excludeAllergens ?? [];
  if (r.allergens.some((a) => ex.includes(a))) return false;
  const exIng = (opts.excludeIngredients ?? []).map((s) => s.toLowerCase());
  if (r.ing.some((x) => exIng.some((e) => x.name.toLowerCase().includes(e)))) return false;
  return true;
}

function candidates(meal, day, plan, used, opts) {
  const maxPrep = opts.maxPrepWeekday ?? 40;
  const prev = day > 0 ? getRecipe(plan[day - 1][meal]) : null;
  return recipes.filter((r) => {
    if (r.meal !== meal || !allowed(r, opts) || used.has(r.id)) return false;
    if (day < 5 && r.prep > maxPrep) return false;
    if (prev && prev.main === r.main) return false; // ne isti glavni sastojak 2 dana zaredom
    if (meal === "vecera" && plan[day].rucak) {
      const lunch = getRecipe(plan[day].rucak);
      if (lunch.main === r.main) return false; // ručak i večera istog dana različiti
    }
    return true;
  });
}

export function scorePlan(plan, opts = {}) {
  const rs = plan.flatMap((d) => MEALS.map((m) => getRecipe(d[m])));
  let s = 0;
  const fishTarget = opts.fishPerWeek ?? 2;
  const fish = rs.filter((r) => r.main === "riba").length;
  s -= Math.abs(fish - fishTarget) * 6;
  // gvožđe: bar jedan izvor svaki dan
  for (const d of plan) {
    const iron = MEALS.some((m) => getRecipe(d[m]).tags.includes("gvozdje"));
    if (!iron) s -= 8;
  }
  // raznovrsnost glavnih sastojaka u ručku/večeri
  const mainCount = {};
  for (const r of rs) mainCount[r.main] = (mainCount[r.main] ?? 0) + 1;
  for (const [k, c] of Object.entries(mainCount)) if (c > 6) s -= (c - 6) * 3;
  // crveno meso / mahunarke bar po 2 puta
  if ((mainCount.mahunarke ?? 0) < 2) s -= 5;
  if ((mainCount.meso ?? 0) < 2) s -= 5;
  // ponavljanje istog sastojka (pirinač, krompir...) previše puta
  const ing = {};
  for (const r of rs) for (const x of new Set(r.ing.map((x) => x.name.split(" (")[0]))) ing[x] = (ing[x] ?? 0) + 1;
  for (const [k, c] of Object.entries(ing)) if (c > 8 && !["ulje", "mleko"].includes(k)) s -= (c - 8);
  // bar 3 obroka sa hranom koja se hvata prstima dnevno nije potrebno, ali bar 1/dan
  for (const d of plan) if (!MEALS.some((m) => getRecipe(d[m]).tags.includes("prsti"))) s -= 3;
  return s;
}

export function generatePlan(opts = {}) {
  const attempts = 400;
  const seed = opts.seed ?? 1;
  let best = null, bestScore = -Infinity;
  for (let a = 0; a < attempts; a++) {
    const rnd = mulberry32(seed * 100003 + a);
    const plan = DAYS.map(() => ({}));
    const used = new Set();
    let ok = true;
    // prvo zaključani obroci
    for (const [key, id] of Object.entries(opts.locked ?? {})) {
      const [d, m] = key.split("-");
      plan[+d][m] = id; used.add(id);
    }
    let fishCount = [...used].filter((id) => getRecipe(id).main === "riba").length;
    outer: for (let d = 0; d < 7; d++) {
      for (const m of ["rucak", "vecera", "dorucak"]) {
        if (plan[d][m]) continue;
        let c = candidates(m, d, plan, used, opts);
        if ((opts.fishPerWeek ?? 2) <= fishCount) c = c.filter((r) => r.main !== "riba");
        if (!c.length) { ok = false; break outer; }
        const pick = shuffle(c, rnd)[0];
        plan[d][m] = pick.id; used.add(pick.id);
        if (pick.main === "riba") fishCount++;
      }
    }
    if (!ok) continue;
    const sc = scorePlan(plan, opts);
    if (sc > bestScore) { best = plan; bestScore = sc; }
  }
  if (!best) throw new Error("Nema dovoljno recepata za zadata ograničenja.");
  return { plan: best, score: bestScore };
}

/** Zameni jedan obrok drugim (nasumičnim) receptom koji poštuje pravila. */
export function swapMeal(plan, day, meal, opts = {}) {
  const used = new Set(plan.flatMap((d) => MEALS.map((m) => d[m])));
  const copy = plan.map((d) => ({ ...d }));
  const cur = copy[day][meal];
  copy[day][meal] = undefined;
  used.delete(cur); used.add(cur); // trenutni ostaje "iskorišćen" da se ne vrati isti
  let c = candidates(meal, day, copy, used, opts);
  // proveri i sledeći dan da ne bi imali isti glavni sastojak
  const next = day < 6 ? getRecipe(copy[day + 1][meal]) : null;
  if (next) c = c.filter((r) => r.main !== next.main);
  if (!c.length) { copy[day][meal] = cur; return copy; }
  const rnd = mulberry32((opts.seed ?? 1) + day * 7 + Date.now() % 1000);
  copy[day][meal] = shuffle(c, rnd)[0].id;
  return copy;
}

/** Lista za kupovinu: svaki recept se kuva jednom; ako se isti sastojak javlja više puta, sabira se. */
export function shoppingList(plan) {
  const agg = new Map();
  for (const d of plan) for (const m of MEALS) {
    const r = getRecipe(d[m]);
    for (const x of r.ing) {
      const key = `${x.cat}|${x.name}|${x.unit}`;
      const e = agg.get(key) ?? { ...x, amount: 0 };
      e.amount += x.amount;
      agg.set(key, e);
    }
  }
  const out = {};
  for (const e of agg.values()) (out[e.cat] ??= []).push(e);
  for (const k of Object.keys(out)) out[k].sort((a, b) => a.name.localeCompare(b.name, "sr"));
  return out;
}

/** Alergeni ove nedelje – da vidiš šta si uvodila. */
export function weekAllergens(plan) {
  const s = new Set();
  for (const d of plan) for (const m of MEALS) getRecipe(d[m]).allergens.forEach((a) => s.add(a));
  return [...s];
}
