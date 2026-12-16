"use client";

import { useActionState } from "react";
import { Field, FormMessage } from "@/components/field";
import { Button } from "@/components/ui/button";
import { messages as m } from "@/i18n";
import { sendMagicLink, type LoginState } from "./actions";

export function LoginForm({ next, linkInvalid }: { next: string; linkInvalid: boolean }) {
  const [state, action, pending] = useActionState(sendMagicLink, { status: "idle" } as LoginState);

  if (state.status === "sent") {
    return (
      <div className="flex flex-col gap-3 rounded-xl border p-4">
        <h2 className="text-lg font-semibold">{m.auth.sentTitle}</h2>
        <p>{m.auth.sent(state.email)}</p>
        <p className="text-sm text-muted-foreground">{m.auth.sentHint}</p>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      {linkInvalid && state.status === "idle" ? (
        <FormMessage tone="error">{m.auth.linkInvalid}</FormMessage>
      ) : null}
      <input type="hidden" name="next" value={next} />
      <Field
        id="email"
        name="email"
        type="email"
        label={m.auth.email}
        placeholder={m.auth.emailPlaceholder}
        autoComplete="email"
        inputMode="email"
        required
        error={state.status === "invalid" ? m.forms.errors[state.error] : undefined}
      />
      {state.status === "failed" ? (
        <FormMessage tone="error">
          {state.reason === "rate_limited" ? m.auth.rateLimited : m.forms.failed}
        </FormMessage>
      ) : null}
      <Button type="submit" disabled={pending} className="h-11 text-base">
        {pending ? m.auth.sending : m.auth.send}
      </Button>
    </form>
  );
}
