/**
 * Validates the system seed and prints a summary in Serbian (dev tool).
 *   pnpm seed:check            → summary; exit code 1 if any validation issue
 *   pnpm seed:check <slug>     → one recipe with its derived facts
 */
import { buildCatalog, deriveRecipeFacts, type RecipeFacts } from "@/domain/derive";
import { ALLERGENS, MEAL_TYPES, type MealType } from "@/domain/enums";
import type { Recipe } from "@/domain/schemas";
import { formatIssue, validateCatalog, validateRecipes } from "@/domain/validate";
import { messages } from "@/i18n";
import { loadSeed } from "@/seed/load";

const L = messages.labels;
const { ingredients, recipes } = loadSeed();
const catalog = buildCatalog(ingredients);
const facts = new Map(recipes.map((r) => [r.slug, deriveRecipeFacts(r, catalog)]));
const factsOf = (r: Recipe) => facts.get(r.slug) as RecipeFacts;

const num = (n: number) => String(n).replace(".", ",");
const list = (items: string[]) => (items.length ? items.join(", ") : "—");
const pad = (s: string | number, width: number) => String(s).padStart(width);

function printRecipe(slug: string) {
  const recipe = recipes.find((r) => r.slug === slug);
  if (!recipe) {
    const similar = recipes.filter((r) => r.slug.includes(slug)).map((r) => r.slug);
    console.log(`Nema recepta "${slug}".${similar.length ? ` Možda: ${similar.join(", ")}` : ""}`);
    process.exitCode = 1;
    return;
  }
  const f = factsOf(recipe);
  const meta = [
    recipe.mealTypes.map((m) => L.mealTypes[m]).join("/"),
    `${recipe.prepMinutes} min`,
    `${recipe.baseServings} porc.`,
    recipe.legacyId && `prototip ${recipe.legacyId}`,
  ].filter(Boolean);
  console.log(`\n${recipe.name}  [${meta.join(" · ")}]\n\nSastojci:`);
  for (const item of recipe.ingredients) {
    const ingredient = catalog.get(item.ingredient);
    const amount =
      item.unit === "pinch" ? L.units.pinch : `${num(item.amount)} ${L.units[item.unit]}`;
    console.log(
      `  - ${ingredient?.nameSr ?? item.ingredient}: ${amount}${item.note ? ` (${item.note})` : ""}`,
    );
  }
  console.log("\nKoraci:");
  recipe.steps.forEach((step, i) => console.log(`  ${i + 1}. ${step}`));
  console.log(
    `\nAlergeni (izračunato iz sastojaka): ${list(f.allergens.map((a) => L.allergens[a]))}`,
  );
  console.log(`Može sadržati tragove: ${list(f.mayContain.map((a) => L.allergens[a]))}`);
  console.log(`Oznake: ${list(f.tags.map((t) => L.tags[t]))}`);
  if (f.chokingHazard) {
    const risky = recipe.ingredients
      .map((i) => catalog.get(i.ingredient))
      .filter((i) => i?.chokingHazard)
      .map((i) => `${i?.nameSr}: ${i?.note ?? "iseći/izgnječiti"}`);
    console.log(`Rizik od gušenja:\n${risky.map((r) => `  ! ${r}`).join("\n")}`);
  }
  if (recipe.needsReview) console.log("\n⚠ Čeka pregled pedijatra/nutricioniste.");
}

function printSummary() {
  const issues = [...validateCatalog(ingredients), ...validateRecipes(recipes, catalog)];
  const blocked = ingredients.filter((i) => i.blocked).map((i) => i.nameSr);
  const ageGated = ingredients.filter((i) => i.minAgeMonths > 0 && !i.blocked);

  console.log("\nBEBA PLANER — provera podataka (data/seed)\n");
  console.log(`Katalog: ${ingredients.length} sastojaka`);
  console.log(`  zabranjeni: ${blocked.join(", ")}`);
  console.log(
    `  sa minimalnim uzrastom: ${ageGated.map((i) => `${i.nameSr} (od ${i.minAgeMonths} m)`).join(", ")}`,
  );
  console.log(
    `Validacija: ${issues.length === 0 ? "OK, nema problema" : `${issues.length} problema`}`,
  );
  for (const issue of issues) console.log(`  ✗ ${formatIssue(issue)}`);

  const stage = recipes.filter((r) => r.stages.some((s) => s.stage === "12_18"));
  console.log(`\nRecepti za ${L.stages["12_18"]}:`);
  console.log("               ukupno  gvožđe  brzo≤15  jede rukom  bez alergena");
  const row = (mealType: MealType) => {
    const rs = stage.filter((r) => r.mealTypes.includes(mealType));
    const c = (pred: (f: RecipeFacts) => boolean) => rs.filter((r) => pred(factsOf(r))).length;
    console.log(
      `  ${L.mealTypes[mealType].padEnd(12)}${pad(rs.length, 7)}${pad(
        c((f) => f.ironRich),
        8,
      )}` +
        `${pad(
          c((f) => f.quick),
          9,
        )}${pad(
          c((f) => f.tags.includes("finger_food")),
          12,
        )}` +
        `${pad(
          c((f) => f.allergens.length === 0),
          14,
        )}`,
    );
  };
  MEAL_TYPES.forEach(row);

  const perAllergen = ALLERGENS.map(
    (a) => [a, recipes.filter((r) => factsOf(r).allergens.includes(a)).length] as const,
  )
    .filter(([, n]) => n > 0)
    .sort((x, y) => y[1] - x[1]);
  console.log(
    `\nKoliko recepata sadrži alergen: ${perAllergen.map(([a, n]) => `${L.allergens[a]} ${n}`).join(" · ")}`,
  );

  const reviewedRecipes = recipes.filter((r) => !r.needsReview).length;
  const reviewedIngredients = ingredients.filter((i) => !i.needsReview).length;
  console.log(
    `\nPregled stručnjaka: ${reviewedRecipes}/${recipes.length} recepata i ` +
      `${reviewedIngredients}/${ingredients.length} sastojaka (ostalo je needs_review).`,
  );
  console.log(
    "\nDetalj recepta: pnpm seed:check <slug>   npr. pnpm seed:check mafini-od-banane-i-ovsa\n",
  );
  if (issues.length > 0) process.exitCode = 1;
}

const slug = process.argv[2];
if (slug) printRecipe(slug);
else printSummary();
