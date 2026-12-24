"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/field";
import { Button } from "@/components/ui/button";
import { messages as m } from "@/i18n";
import { buildShoppingList, type ShoppingActionState } from "./actions";

export function BuildListForm({
  babyId,
  weekStart,
  planId,
}: {
  babyId: string;
  weekStart: string;
  planId: string;
}) {
  const [state, action, pending] = useActionState(
    buildShoppingList.bind(null, babyId, weekStart, planId),
    {} as ShoppingActionState,
  );
  return (
    <form action={action} className="flex flex-col gap-2">
      <Button type="submit" disabled={pending} className="h-11 text-base">
        {pending ? m.shopping.building : m.shopping.build}
      </Button>
      {state.error ? <FormMessage tone="error">{state.error}</FormMessage> : null}
    </form>
  );
}
