"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { messages as m } from "@/i18n";
import { ActionMessage } from "./action-message";
import { createPlan, type PlanActionState } from "./actions";

export function CreatePlanForm({ babyId, weekStart }: { babyId: string; weekStart: string }) {
  const [state, action, pending] = useActionState(
    createPlan.bind(null, babyId, weekStart),
    {} as PlanActionState,
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <Button type="submit" disabled={pending} className="h-11 text-base">
        {pending ? m.plan.creating : m.plan.create}
      </Button>
      <ActionMessage state={state} />
    </form>
  );
}
