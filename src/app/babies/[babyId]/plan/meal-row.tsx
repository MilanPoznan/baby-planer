"use client";

import { Lock, LockOpen, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { WeekPlanMeal } from "@/db/planning";
import type { Allergen } from "@/domain/enums";
import { messages as m } from "@/i18n";
import { cn } from "@/lib/utils";
import { ActionMessage } from "./action-message";
import { setMealLock, swapMeal, type PlanActionState } from "./actions";

const allergenNames = (allergens: readonly Allergen[]) =>
  allergens.map((a) => m.labels.allergens[a]).join(", ");

/** One meal of the plan: recipe link, marks, and the lock and swap buttons. */
export function MealRow({
  meal,
  babyId,
  weekStart,
  planId,
  planPath,
}: {
  meal: WeekPlanMeal;
  babyId: string;
  weekStart: string;
  planId: string;
  planPath: string;
}) {
  const ids = [babyId, weekStart, planId, meal.day, meal.slot] as const;
  const [swapState, swap, swapping] = useActionState(
    swapMeal.bind(null, ...ids),
    {} as PlanActionState,
  );
  const [lockState, lock, locking] = useActionState(
    setMealLock.bind(null, ...ids, !meal.locked),
    {} as PlanActionState,
  );
  const busy = swapping || locking;
  const href = `/recipes/${meal.recipe.slug}?from=${encodeURIComponent(planPath)}`;

  return (
    <li className="flex flex-col gap-2 py-2 first:pt-0 last:pb-0">
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">{m.labels.slots[meal.slot]}</span>
          <Link href={href} className="font-medium underline-offset-4 hover:underline">
            {meal.recipe.name}
          </Link>
          <span className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>{m.plan.minutes(meal.recipe.prepMinutes)}</span>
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
        </div>
        <form action={lock}>
          <Button
            type="submit"
            variant={meal.locked ? "secondary" : "ghost"}
            disabled={busy}
            aria-pressed={meal.locked}
            aria-label={meal.locked ? m.plan.unlock : m.plan.lock}
            title={meal.locked ? m.plan.unlock : m.plan.lock}
            className="size-10"
          >
            {meal.locked ? <Lock /> : <LockOpen className="text-muted-foreground" />}
          </Button>
        </form>
        {meal.locked ? null : (
          <form action={swap}>
            <Button
              type="submit"
              variant="ghost"
              disabled={busy}
              aria-label={m.plan.swap}
              title={m.plan.swap}
              className="size-10"
            >
              <RefreshCw className={cn(swapping && "animate-spin")} />
            </Button>
          </form>
        )}
      </div>
      <ActionMessage state={lockState} />
      <ActionMessage state={swapState} />
    </li>
  );
}
