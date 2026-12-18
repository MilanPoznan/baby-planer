import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadBabyAllergens } from "@/db/babies";
import { messages as m } from "@/i18n";
import { requireUser } from "@/server/auth";
import { withUser } from "@/server/db";
import { AllergenForm } from "./allergen-form";

export default function AllergensPage({ params }: PageProps<"/babies/[babyId]/allergens">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-8">
      <Link href="/" className="text-sm text-muted-foreground">
        ← {m.allergens.back}
      </Link>
      <Suspense fallback={<p className="text-muted-foreground">{m.common.loading}</p>}>
        <Allergens params={params} />
      </Suspense>
      <p className="text-xs text-muted-foreground">{m.disclaimer.short}</p>
    </main>
  );
}

async function Allergens({ params }: Pick<PageProps<"/babies/[babyId]/allergens">, "params">) {
  const { babyId } = await params;
  const user = await requireUser(`/babies/${babyId}/allergens`);
  // A malformed id is not a database error, just a page that doesn't exist.
  if (!/^[0-9a-f-]{36}$/i.test(babyId)) notFound();
  const baby = await withUser(user, (tx) => loadBabyAllergens(tx, babyId));
  if (!baby) notFound();

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{m.allergens.title(baby.name)}</h1>
        <p className="text-muted-foreground">{m.allergens.intro(baby.name)}</p>
      </div>
      <AllergenForm babyId={baby.id} statuses={baby.statuses} />
      <div className="flex flex-col gap-2 text-sm text-muted-foreground">
        <p>{m.allergens.unknownNote}</p>
        <p>{m.allergens.excludedNote}</p>
      </div>
    </>
  );
}
