"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { messages as m } from "@/i18n";
import { ActionMessage } from "./action-message";
import { regenerateWeek, type PlanActionState } from "./actions";

/** "Make the plan again", with a confirmation step (every unlocked meal changes). */
export function RegenerateForm({
  babyId,
  weekStart,
  planId,
}: {
  babyId: string;
  weekStart: string;
  planId: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [state, action, pending] = useActionState(
    regenerateWeek.bind(null, babyId, weekStart, planId),
    {} as PlanActionState,
  );

  return (
    <form action={action} onSubmit={() => setConfirming(false)} className="flex flex-col gap-3">
      {confirming ? (
        <div className="flex flex-col gap-3 rounded-xl border p-3">
          <p className="text-sm">{m.plan.regenerateHint}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              onClick={() => setConfirming(false)}
            >
              {m.plan.cancel}
            </Button>
            <Button type="submit" className="h-11">
              {m.plan.regenerateConfirm}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          className="h-11 text-base"
          onClick={() => setConfirming(true)}
        >
          {pending ? m.plan.creating : m.plan.regenerate}
        </Button>
      )}
      <ActionMessage state={state} />
    </form>
  );
}
