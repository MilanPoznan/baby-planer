"use client";

import { useActionState } from "react";
import { Field, FormMessage } from "@/components/field";
import { Button } from "@/components/ui/button";
import { messages as m } from "@/i18n";
import { acceptInviteAction, type AcceptState } from "./actions";

export function AcceptForm({ code }: { code: string }) {
  const [state, action, pending] = useActionState(
    acceptInviteAction.bind(null, code),
    {} as AcceptState,
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field
        id="displayName"
        name="displayName"
        label={m.invite.displayName}
        placeholder={m.invite.displayNamePlaceholder}
        autoComplete="given-name"
        maxLength={60}
        required
        error={state.fieldError ? m.forms.errors[state.fieldError] : undefined}
      />
      {state.inviteError ? (
        <FormMessage tone="error">{m.invite.errors[state.inviteError]}</FormMessage>
      ) : null}
      <Button type="submit" disabled={pending} className="h-11 text-base">
        {pending ? m.invite.accepting : m.invite.accept}
      </Button>
    </form>
  );
}
