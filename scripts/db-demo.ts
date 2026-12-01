/**
 * M3 demo on the local database: a test family, a plan generated from the
 * database and saved, the shopping list, and proof that the same seed gives
 * the same plan again.
 *
 *   pnpm db:demo                       plan for next Monday, seed 7
 *   pnpm db:demo --seed=12             another plan for the same week (the old one is archived)
 *   pnpm db:demo --week-start=2026-12-14
 */
import { eq } from "drizzle-orm";
import { createBaby, createHousehold, setAllergenStatuses } from "@/db/babies";
import { loadRecipesByIds } from "@/db/catalog";
import { LOCAL_DB_DIR, openPglite } from "@/db/pglite";
import { generateAndSavePlan, loadPlannerInput } from "@/db/planning";
import { loadPlan } from "@/db/plans";
import { baby, household, plan as planTable } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { syncShoppingList } from "@/db/shopping";
import { addDays, dayOfWeek, type LocalDate } from "@/domain/dates";
import { ALLERGENS, DAYS, SLOTS } from "@/domain/enums";
import { generatePlan } from "@/domain/planner";
import { messages } from "@/i18n";
import { loadSeed } from "@/seed/load";

const L = messages.labels;
const DEMO_HOUSEHOLD = "Probno domaćinstvo";

const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, "").split("=");
    return [key as string, value ?? "true"];
  }),
);

function nextMonday(): LocalDate {
  const today = new Date().toISOString().slice(0, 10);
  return addDays(today, (7 - dayOfWeek(today)) % 7);
}

async function main() {
  const weekStart = args.get("week-start") ?? nextMonday();
  const seed = Number(args.get("seed") ?? 7);
  const { db, close } = await openPglite(LOCAL_DB_DIR);
  try {
    await seedDatabase(db, loadSeed()); // idempotent: only writes what changed

    // The test family: 14 months on 2026-12-07, everything introduced except peanut (avoided).
    let [family] = await db
      .select({ householdId: household.id, babyId: baby.id })
      .from(household)
      .innerJoin(baby, eq(baby.householdId, household.id))
      .where(eq(household.name, DEMO_HOUSEHOLD));
    if (!family) {
      const householdId = await createHousehold(db, { name: DEMO_HOUSEHOLD });
      const babyId = await createBaby(db, { householdId, name: "Beba", birthDate: "2025-10-01" });
      await setAllergenStatuses(
        db,
        babyId,
        Object.fromEntries(ALLERGENS.map((a) => [a, a === "peanut" ? "avoid" : "introduced_ok"])),
      );
      family = { householdId, babyId };
      console.log(`Napravljeno: "${DEMO_HOUSEHOLD}" sa bebom (izbegava kikiriki).`);
    }

    const result = await generateAndSavePlan(db, { babyId: family.babyId, weekStart, seed });
    if (!result.ok) {
      console.error(`✗ Plan nije napravljen: ${result.error.code}`);
      process.exitCode = 1;
      return;
    }
    const stored = (await loadPlan(db, result.planId))!;
    const names = new Map(
      (
        await loadRecipesByIds(
          db,
          stored.items.map((i) => i.recipeId),
        )
      ).map((r) => [r.recipe.slug, r.recipe.name]),
    );

    console.log(
      `\nPLAN IZ BAZE — nedelja od ${weekStart} · seed ${seed} · ocena ${stored.score.total.toFixed(2)}`,
    );
    console.log(`id plana: ${stored.id}`);
    for (const day of DAYS) {
      console.log(`\n${L.days[day]!.toUpperCase()}`);
      for (const slot of SLOTS) {
        const item = stored.items.find((i) => i.day === day && i.slot === slot)!;
        console.log(
          `  ${L.slots[slot].padEnd(17)} ${names.get(item.recipe)}${item.locked ? " 🔒" : ""}`,
        );
      }
    }

    const list = await syncShoppingList(db, stored.id);
    console.log(`\nLista za kupovinu snimljena: ${list.length} stavki.`);

    // Done criterion of M3: the stored seed and config give the same plan again.
    const input = await loadPlannerInput(db, {
      babyId: family.babyId,
      weekStart,
      seed: stored.seed,
      config: stored.config,
    });
    const again = input.ok ? generatePlan(input.input) : null;
    const same =
      again?.ok === true &&
      JSON.stringify(again.items) ===
        JSON.stringify(
          stored.items.map(({ day, slot, recipe, locked }) => ({ day, slot, recipe, locked })),
        );
    console.log(
      same ? "✓ Ponovo generisan sa istim seed-om: isti plan." : "✗ Ponovljeni plan se razlikuje!",
    );
    if (!same) process.exitCode = 1;

    const history = await db
      .select({ status: planTable.status })
      .from(planTable)
      .where(eq(planTable.babyId, family.babyId));
    const archived = history.filter((p) => p.status === "archived").length;
    console.log(`Planova u bazi za ovu bebu: ${history.length} (arhiviranih: ${archived}).`);
  } finally {
    await close();
  }
}

void main();
