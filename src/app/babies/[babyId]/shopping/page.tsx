import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LiveRefresh } from "@/components/live-refresh";
import { buttonVariants } from "@/components/ui/button";
import { loadBabyAllergens } from "@/db/babies";
import { loadWeekShoppingList, type ShoppingRow, type WeekShoppingList } from "@/db/shopping";
import { startOfWeek } from "@/domain/dates";
import { messages as m } from "@/i18n";
import { localDateIn } from "@/lib/local-date";
import { isUuid, parseWeekParam } from "@/lib/params";
import { requireUser } from "@/server/auth";
import { withUser } from "@/server/db";
import { WeekTabs } from "../week-tabs";
import { AddItemForm } from "./add-item-form";
import { BuildListForm } from "./build-list-form";
import { ShoppingItemRow } from "./shopping-item-row";

type Props = PageProps<"/babies/[babyId]/shopping">;

export default function ShoppingPage({ params, searchParams }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-8">
      <Suspense fallback={<p className="text-muted-foreground">{m.common.loading}</p>}>
        <Shopping params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Shopping({ params, searchParams }: Props) {
  const { babyId } = await params;
  const { week } = await searchParams;
  const user = await requireUser(
    `/babies/${babyId}/shopping${typeof week === "string" ? `?week=${week}` : ""}`,
  );
  if (!isUuid(babyId)) notFound();
  const now = new Date();
  const data = await withUser(user, async (tx) => {
    const baby = await loadBabyAllergens(tx, babyId);
    if (!baby) return null;
    const thisWeek = startOfWeek(localDateIn(now, baby.timezone));
    const weekStart = parseWeekParam(week) ?? thisWeek;
    return { baby, thisWeek, weekStart, list: await loadWeekShoppingList(tx, babyId, weekStart) };
  });
  if (!data) notFound();
  const { baby, thisWeek, weekStart, list } = data;
  const planHref = `/babies/${baby.id}/plan?week=${weekStart}`;

  return (
    <>
      <Link href={planHref} className="text-sm text-muted-foreground">
        ← {m.shopping.backToPlan}
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">{m.shopping.title}</h1>
      <WeekTabs basePath={`/babies/${baby.id}/shopping`} thisWeek={thisWeek} current={weekStart} />
      <LiveRefresh />

      {!list ? (
        <section className="flex flex-col gap-3 rounded-xl border p-4">
          <p>{m.shopping.noPlan}</p>
          <Link href={planHref} className={buttonVariants({ className: "h-11 text-base" })}>
            {m.shopping.toPlan}
          </Link>
        </section>
      ) : list.items.length === 0 ? (
        <section className="flex flex-col gap-3 rounded-xl border p-4">
          <p>{m.shopping.notBuilt}</p>
          <BuildListForm babyId={baby.id} weekStart={weekStart} planId={list.planId} />
        </section>
      ) : (
        <ListView list={list} babyId={baby.id} weekStart={weekStart} />
      )}
    </>
  );
}

function ListView({
  list,
  babyId,
  weekStart,
}: {
  list: WeekShoppingList;
  babyId: string;
  weekStart: string;
}) {
  const needed = list.items.filter((i) => !i.noLongerNeeded);
  const fromPlan = needed.filter((i) => i.source === "plan");
  const groups = [
    ...list.categoryOrder.map((category) => ({
      key: category,
      title: m.labels.categories[category],
      items: fromPlan.filter((i) => i.category === category),
      hint: null,
    })),
    {
      key: "manual",
      title: m.shopping.manual,
      items: needed.filter((i) => i.source === "manual"),
      hint: null,
    },
    {
      key: "gone",
      title: m.shopping.noLongerNeeded,
      items: list.items.filter((i) => i.noLongerNeeded),
      hint: m.shopping.noLongerNeededHint,
    },
  ].filter((group) => group.items.length > 0);
  const row = (item: ShoppingRow) => (
    <ShoppingItemRow key={item.id} item={item} babyId={babyId} weekStart={weekStart} />
  );

  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="font-medium">
          {m.shopping.progress(needed.filter((i) => i.checked).length, needed.length)}
        </p>
        <p className="text-xs text-muted-foreground">{m.shopping.live}</p>
      </div>
      {groups.map((group) => (
        <section key={group.key} className="flex flex-col gap-1">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase">{group.title}</h2>
          {group.hint ? <p className="text-xs text-muted-foreground">{group.hint}</p> : null}
          <ul className="flex flex-col divide-y">{group.items.map(row)}</ul>
        </section>
      ))}
      <AddItemForm babyId={babyId} weekStart={weekStart} planId={list.planId} />
    </>
  );
}
