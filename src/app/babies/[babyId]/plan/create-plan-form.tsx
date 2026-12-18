"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/field";
import { Button } from "@/components/ui/button";
import { messages as m } from "@/i18n";
import { createPlan, type CreatePlanState } from "./actions";

export function CreatePlanForm({ babyId, weekStart }: { babyId: string; weekStart: string }) {
  const [state, action, pending] = useActionState(
    createPlan.bind(null, babyId, weekStart),
    {} as CreatePlanState,
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <Button type="submit" disabled={pending} className="h-11 text-base">
        {pending ? m.plan.creating : m.plan.create}
      </Button>
      {state.error ? <FormMessage tone="error">{state.error}</FormMessage> : null}
      {state.emptySlots ? (
        <div className="flex flex-col gap-1 text-sm">
          <p className="font-medium">{m.plan.emptySlots}</p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-muted-foreground">
            {state.emptySlots.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </form>
  );
}
