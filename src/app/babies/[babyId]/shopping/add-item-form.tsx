"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { messages as m } from "@/i18n";
import { MAX_NAME_LENGTH } from "@/lib/forms";
import { addShoppingItem, type ShoppingActionState } from "./actions";

export function AddItemForm({
  babyId,
  weekStart,
  planId,
}: {
  babyId: string;
  weekStart: string;
  planId: string;
}) {
  const [state, action, pending] = useActionState(
    addShoppingItem.bind(null, babyId, weekStart, planId),
    {} as ShoppingActionState,
  );
  return (
    <form action={action} className="flex flex-col gap-2">
      <label htmlFor="shopping-label" className="text-sm font-medium">
        {m.shopping.addLabel}
      </label>
      <div className="flex gap-2">
        <Input
          id="shopping-label"
          name="label"
          // React resets the form after the action: empty after an add, the text again after an error.
          defaultValue={state.value ?? ""}
          placeholder={m.shopping.addPlaceholder}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="off"
          aria-invalid={state.error ? true : undefined}
          className="flex-1"
        />
        <Button type="submit" disabled={pending} className="h-11 px-4 text-base">
          {pending ? m.shopping.adding : m.shopping.add}
        </Button>
      </div>
      {state.error ? <FormMessage tone="error">{state.error}</FormMessage> : null}
    </form>
  );
}
