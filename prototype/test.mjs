import assert from "node:assert";
import { recipes, MEALS, ALLERGENS } from "./recipes.mjs";
import { generatePlan, getRecipe, DAYS, swapMeal, shoppingList } from "./planner.mjs";

// 1. Validacija podataka
for (const m of MEALS) assert.equal(recipes.filter((r) => r.meal === m).length, 20, `20 recepata za ${m}`);
assert.equal(new Set(recipes.map((r) => r.id)).size, recipes.length, "jedinstveni id");
const banned = ["med", "so", "šećer", "secer", "orah", "badem", "lešnik", "grožđe"];
for (const r of recipes) {
  r.allergens.forEach((a) => assert(ALLERGENS.includes(a), `${r.id} nepoznat alergen ${a}`));
  assert(r.ing.length >= 2 && r.steps.length >= 1, r.id);
  for (const x of r.ing) assert(!banned.includes(x.name.toLowerCase()), `${r.id} zabranjen sastojak ${x.name}`);
  // alergen mora biti označen ako se sastojak pojavljuje
  const names = r.ing.map((x) => x.name.toLowerCase()).join(" ");
  if (/jaj/.test(names)) assert(r.allergens.includes("jaja"), `${r.id} fali alergen jaja`);
  if (/mleko|jogurt|sir|skuta/.test(names)) assert(r.allergens.includes("mleko"), `${r.id} fali alergen mleko`);
  if (/riba|losos|oslić|pastrmka/.test(names)) assert(r.allergens.includes("riba"), `${r.id} fali alergen riba`);
}
console.log("✓ podaci OK (60 recepata)");

// 2. Pravila plana za 30 različitih seed-ova
let fishCounts = [], ironDays = 0;
for (let seed = 1; seed <= 30; seed++) {
  const { plan } = generatePlan({ seed });
  const ids = plan.flatMap((d) => MEALS.map((m) => d[m]));
  assert.equal(ids.length, 21); assert.equal(new Set(ids).size, 21, "bez ponavljanja u nedelji");
  plan.forEach((d, i) => {
    assert.notEqual(getRecipe(d.rucak).main, getRecipe(d.vecera).main, "ručak≠večera main");
    if (i > 0) for (const m of MEALS)
      assert.notEqual(getRecipe(d[m]).main, getRecipe(plan[i - 1][m]).main, `isti main 2 dana (${DAYS[i]} ${m})`);
    if (i < 5) for (const m of MEALS) assert(getRecipe(d[m]).prep <= 40, "radni dan ≤40 min");
    if (MEALS.some((m) => getRecipe(d[m]).tags.includes("gvozdje"))) ironDays++;
  });
  fishCounts.push(ids.filter((id) => getRecipe(id).main === "riba").length);
}
console.log("✓ pravila OK za 30 seed-ova | riba/nedelji:", [...new Set(fishCounts)].join(","), "| dani sa gvožđem:", ironDays, "/ 210");

// 3. Isključenja
const { plan: p2 } = generatePlan({ seed: 5, excludeAllergens: ["kikiriki", "jaja", "riba"], excludeIngredients: ["tofu"] });
for (const d of p2) for (const m of MEALS) {
  const r = getRecipe(d[m]);
  assert(!r.allergens.some((a) => ["kikiriki", "jaja", "riba"].includes(a)));
  assert(!r.ing.some((x) => x.name.includes("tofu")));
}
console.log("✓ isključenja alergena/sastojaka rade");

// 4. Zaključavanje + zamena
const { plan: p3 } = generatePlan({ seed: 3, locked: { "0-rucak": "r06", "4-vecera": "v11" } });
assert.equal(p3[0].rucak, "r06"); assert.equal(p3[4].vecera, "v11");
const sw = swapMeal(p3, 2, "rucak", { seed: 3 });
assert.notEqual(sw[2].rucak, p3[2].rucak);
assert.equal(new Set(sw.flatMap((d) => MEALS.map((m) => d[m]))).size, 21);
console.log("✓ zaključavanje i zamena rade");

// 5. Lista za kupovinu
const sl = shoppingList(p3);
assert(Object.keys(sl).length >= 5);
console.log("✓ lista za kupovinu:", Object.values(sl).flat().length, "stavki");
