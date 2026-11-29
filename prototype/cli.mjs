import { generatePlan, getRecipe, shoppingList, weekAllergens, DAYS, swapMeal } from "./planner.mjs";
import { MEALS } from "./recipes.mjs";

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, "").split("=");
  return [k, v ?? true];
}));
const opts = {
  seed: +(args.seed ?? 1),
  excludeAllergens: args.bez ? args.bez.split(",") : [],
  excludeIngredients: args.ne ? args.ne.split(",") : [],
};
let { plan, score } = generatePlan(opts);
if (args.swap) { // npr. --swap=2-rucak
  const [d, m] = args.swap.split("-");
  plan = swapMeal(plan, +d, m, opts);
}
const L = { dorucak: "Doručak", rucak: "Ručak", vecera: "Večera" };
console.log(`PLAN (seed ${opts.seed}, ocena ${score})\n`);
plan.forEach((d, i) => {
  console.log(DAYS[i]);
  for (const m of MEALS) {
    const r = getRecipe(d[m]);
    console.log(`  ${L[m].padEnd(8)} ${r.name}  [${r.prep} min${r.tags.includes("gvozdje") ? ", gvožđe" : ""}]`);
  }
});
console.log("\nAlergeni ove nedelje:", weekAllergens(plan).join(", "));
if (args.lista) {
  console.log("\nLISTA ZA KUPOVINU");
  for (const [cat, items] of Object.entries(shoppingList(plan))) {
    console.log(`\n${cat.toUpperCase()}`);
    for (const x of items) console.log(`  - ${x.name}: ${+x.amount.toFixed(2)} ${x.unit}`);
  }
}
