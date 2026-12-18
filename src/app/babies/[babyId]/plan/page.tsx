import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { loadBabyAllergens } from "@/db/babies";
import { loadWeekPlan, type WeekPlan, type WeekPlanMeal } from "@/db/planning";
import { addDays, startOfWeek, type LocalDate } from "@/domain/dates";
import { DAYS, type Allergen } from "@/domain/enums";
import { messages as m } from "@/i18n";
import { formatGoal, formatShortDate, formatWeekDay } from "@/i18n/format";
import { localDateIn } from "@/lib/local-date";
import { isUuid, parseWeekParam } from "@/lib/params";
import { cn } from "@/lib/utils";
import { requireUser } from "@/server/auth";
import { withUser } from "@/server/db";
import { CreatePlanForm } from "./create-plan-form";

type Props = PageProps<"/babies/[babyId]/plan">;

export default function PlanPage({ params, searchParams }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-8">
      <Link href="/" className="text-sm text-muted-foreground">
        ← {m.plan.back}
      </Link>
      <Suspense fallback={<p className="text-muted-foreground">{m.common.loading}</p>}>
        <Plan params={params} searchParams={searchParams} />
      </Suspense>
      <p className="text-xs text-muted-foreground">{m.disclaimer.short}</p>
    </main>
  );
}

const allergenNames = (allergens: readonly Allergen[]) =>
  allergens.map((a) => m.labels.allergens[a]).join(", ");

async function Plan({ params, searchParams }: Props) {
  const { babyId } = await params;
  const { week } = await searchParams;
  const user = await requireUser(
    `/babies/${babyId}/plan${typeof week === "string" ? `?week=${week}` : ""}`,
  );
  if (!isUuid(babyId)) notFound();
  const now = new Date();
  const data = await withUser(user, async (tx) => {
    const baby = await loadBabyAllergens(tx, babyId);
    if (!baby) return null;
    const today = localDateIn(now, baby.timezone);
    const thisWeek = startOfWeek(today);
    const weekStart = parseWeekParam(week) ?? thisWeek;
    return { baby, today, thisWeek, weekStart, plan: await loadWeekPlan(tx, baby, weekStart) };
  });
  if (!data) notFound();
  const { baby, today, thisWeek, weekStart, plan } = data;
  const planPath = `/babies/${baby.id}/plan?week=${weekStart}`;

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{m.plan.title(baby.name)}</h1>
      <WeekTabs babyId={baby.id} thisWeek={thisWeek} current={weekStart} />

      {Object.keys(baby.statuses).length === 0 ? (
        <div className="flex flex-col gap-2 rounded-lg bg-amber-50 p-3 text-sm dark:bg-amber-950/40">
          <p>{m.plan.allergensFirst}</p>
          <Link
            href={`/babies/${baby.id}/allergens`}
            className={buttonVariants({ className: "h-10 text-base" })}
          >
            {m.allergens.fill}
          </Link>
        </div>
      ) : null}

      {plan ? (
        <WeekView plan={plan} weekStart={weekStart} today={today} planPath={planPath} />
      ) : (
        <section className="flex flex-col gap-3 rounded-xl border p-4">
          <p className="font-medium">{m.plan.empty}</p>
          <p className="text-sm text-muted-foreground">{m.plan.createHint}</p>
          <CreatePlanForm babyId={baby.id} weekStart={weekStart} />
        </section>
      )}
    </>
  );
}

function WeekTabs({
  babyId,
  thisWeek,
  current,
}: {
  babyId: string;
  thisWeek: LocalDate;
  current: LocalDate;
}) {
  const weeks = [
    { label: m.plan.thisWeek, start: thisWeek },
    { label: m.plan.nextWeek, start: addDays(thisWeek, 7) },
  ];
  const range = (start: LocalDate) =>
    `${formatShortDate(start)} – ${formatShortDate(addDays(start, 6))}`;
  return (
    <nav className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        {weeks.map(({ label, start }) => (
          <Link
            key={start}
            href={`/babies/${babyId}/plan?week=${start}`}
            aria-current={start === current ? "page" : undefined}
            className={cn(
              "flex min-h-11 flex-col items-center justify-center rounded-lg border px-2 py-1.5 text-sm",
              start === current && "border-primary bg-primary/10 font-medium",
            )}
          >
            <span>{label}</span>
            <span className="text-xs text-muted-foreground">{range(start)}</span>
          </Link>
        ))}
      </div>
      {weeks.some((w) => w.start === current) ? null : (
        <p className="text-sm text-muted-foreground">{range(current)}</p>
      )}
    </nav>
  );
}

function WeekView({
  plan,
  weekStart,
  today,
  planPath,
}: {
  plan: WeekPlan;
  weekStart: LocalDate;
  today: LocalDate;
  planPath: string;
}) {
  const met = plan.goals.filter((g) => g.met).length;
  return (
    <>
      {plan.meals.some((meal) => meal.blockedAllergens.length > 0) ? (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {m.plan.blockedBanner}
        </p>
      ) : null}

      {DAYS.map((day) => {
        const isToday = addDays(weekStart, day) === today;
        const firstOffered = plan.firstOffered.filter((f) => f.day === day);
        return (
          <section
            key={day}
            className={cn("flex flex-col gap-2 rounded-xl border p-3", isToday && "border-primary")}
          >
            <h2 className="flex items-baseline justify-between font-semibold">
              {formatWeekDay(weekStart, day)}
              {isToday ? (
                <span className="text-xs font-medium text-primary">{m.plan.today}</span>
              ) : null}
            </h2>
            {firstOffered.length > 0 ? (
              <div className="flex flex-col gap-1 rounded-lg bg-amber-50 p-2 text-sm dark:bg-amber-950/40">
                <p className="font-medium">
                  {m.plan.firstOffered(allergenNames(firstOffered.map((f) => f.allergen)))}
                </p>
                <p className="text-muted-foreground">{m.plan.firstOfferedAdvice}</p>
              </div>
            ) : null}
            <ul className="flex flex-col divide-y">
              {plan.meals
                .filter((meal) => meal.day === day)
                .map((meal) => (
                  <MealRow key={meal.slot} meal={meal} planPath={planPath} />
                ))}
            </ul>
          </section>
        );
      })}

      <details className="rounded-xl border p-3">
        <summary className="cursor-pointer font-medium">
          {m.plan.goalsTitle(met, plan.goals.length)}
        </summary>
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {plan.goals.map((line) => {
            const { label, value } = formatGoal(line);
            return (
              <li key={line.rule} className="flex gap-2">
                <span aria-hidden className={line.met ? "text-primary" : "text-destructive"}>
                  {line.met ? "✓" : "✗"}
                </span>
                <span>
                  {label}: <span className="text-muted-foreground">{value}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </details>
    </>
  );
}

function MealRow({ meal, planPath }: { meal: WeekPlanMeal; planPath: string }) {
  const href = `/recipes/${meal.recipe.slug}?from=${encodeURIComponent(planPath)}`;
  return (
    <li className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0">
      <span className="text-xs text-muted-foreground">{m.labels.slots[meal.slot]}</span>
      <Link href={href} className="font-medium underline-offset-4 hover:underline">
        {meal.recipe.name}
      </Link>
      <span className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span>{m.plan.minutes(meal.recipe.prepMinutes)}</span>
        {meal.locked ? <span>{m.plan.locked}</span> : null}
        {meal.newAllergens.length > 0 ? (
          <span className="rounded bg-amber-100 px-1.5 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">
            {m.plan.newAllergen(allergenNames(meal.newAllergens))}
          </span>
        ) : null}
        {meal.blockedAllergens.length > 0 ? (
          <span className="rounded bg-destructive/10 px-1.5 font-medium text-destructive">
            {m.plan.blocked(allergenNames(meal.blockedAllergens))}
          </span>
        ) : null}
      </span>
    </li>
  );
}
