import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadIngredientsBySlugs, loadRecipeBySlug } from "@/db/catalog";
import { buildCatalog, deriveRecipeFacts } from "@/domain/derive";
import type { Allergen } from "@/domain/enums";
import { messages as m } from "@/i18n";
import { formatAmount, plural } from "@/i18n/format";
import { safeNextPath } from "@/lib/auth-paths";
import { requireUser } from "@/server/auth";
import { withUser } from "@/server/db";

type Props = PageProps<"/recipes/[slug]">;

export default function RecipePage({ params, searchParams }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-8">
      <Suspense fallback={<p className="text-muted-foreground">{m.common.loading}</p>}>
        <RecipeDetail params={params} searchParams={searchParams} />
      </Suspense>
      <p className="text-xs text-muted-foreground">{m.disclaimer.short}</p>
    </main>
  );
}

const allergenNames = (allergens: readonly Allergen[]) =>
  allergens.map((a) => m.labels.allergens[a]).join(", ");

async function RecipeDetail({ params, searchParams }: Props) {
  const { slug } = await params;
  const { from } = await searchParams;
  // Back to the plan the recipe was opened from; only a path inside the app.
  const back = safeNextPath(typeof from === "string" ? from : null);
  const user = await requireUser(`/recipes/${slug}`);
  const data = await withUser(user, async (tx) => {
    const record = await loadRecipeBySlug(tx, slug);
    if (!record) return null;
    const slugs = record.recipe.ingredients.map((i) => i.ingredient);
    return { recipe: record.recipe, ingredients: await loadIngredientsBySlugs(tx, slugs) };
  });
  if (!data) notFound();
  const { recipe } = data;
  const catalog = buildCatalog(data.ingredients);
  // Allergens and tags always come from the ingredients, never from the recipe itself.
  const facts = deriveRecipeFacts(recipe, catalog);
  const name = (slug: string) => catalog.get(slug)?.nameSr ?? slug;
  const choking = data.ingredients.filter((i) => i.chokingHazard);
  const stageNotes = recipe.stages.filter((s) => s.textureNote || s.portionNote);

  return (
    <>
      <Link href={back} className="text-sm text-muted-foreground">
        ← {m.recipe.back}
      </Link>

      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{recipe.name}</h1>
        <p className="text-sm text-muted-foreground">
          {recipe.mealTypes.map((t) => m.labels.mealTypes[t]).join(", ")} ·{" "}
          {m.recipe.prep(recipe.prepMinutes)}
        </p>
        {facts.tags.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {facts.tags.map((tag) => (
              <li key={tag} className="rounded-full bg-muted px-2 py-0.5 text-xs">
                {m.labels.tags[tag]}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <section className="flex flex-col gap-1 text-sm">
        <h2 className="text-base font-semibold">{m.recipe.allergens}</h2>
        <p>
          {facts.allergens.length > 0
            ? m.recipe.contains(allergenNames(facts.allergens))
            : m.recipe.noAllergens}
        </p>
        {facts.mayContain.length > 0 ? (
          <p className="text-muted-foreground">
            {m.recipe.mayContain(allergenNames(facts.mayContain))}
          </p>
        ) : null}
      </section>

      {facts.chokingHazard ? (
        <section className="flex flex-col gap-1 rounded-lg bg-amber-50 p-3 text-sm dark:bg-amber-950/40">
          <h2 className="font-semibold">{m.recipe.choking}</h2>
          <p>{m.recipe.chokingNote}</p>
          <ul className="flex list-disc flex-col gap-0.5 pl-5">
            {choking.map((i) => (
              <li key={i.slug}>
                {i.nameSr}
                {i.note ? `: ${i.note}` : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">{m.recipe.ingredients}</h2>
        <p className="text-sm text-muted-foreground">
          {m.recipe.servings(
            recipe.baseServings,
            plural(recipe.baseServings, m.recipe.servingForms),
          )}
        </p>
        <ul className="flex flex-col divide-y text-sm">
          {recipe.ingredients.map((i, index) => (
            <li key={index} className="flex justify-between gap-3 py-1.5">
              <span>
                {name(i.ingredient)}
                {i.note ? <span className="text-muted-foreground"> ({i.note})</span> : null}
              </span>
              <span className="shrink-0 text-muted-foreground">
                {formatAmount(i.amount, i.unit)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">{m.recipe.steps}</h2>
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm">
          {recipe.steps.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
      </section>

      {stageNotes.map((s) => (
        <section key={s.stage} className="flex flex-col gap-1 text-sm">
          <h2 className="text-base font-semibold">
            {m.recipe.stageNote(m.labels.stages[s.stage])}
          </h2>
          {s.textureNote ? (
            <p>
              <span className="text-muted-foreground">{m.recipe.texture}:</span> {s.textureNote}
            </p>
          ) : null}
          {s.portionNote ? (
            <p>
              <span className="text-muted-foreground">{m.recipe.portion}:</span> {s.portionNote}
            </p>
          ) : null}
        </section>
      ))}

      {recipe.needsReview ? (
        <p className="text-xs text-muted-foreground">⚠ {m.recipe.needsReview}</p>
      ) : null}
    </>
  );
}
