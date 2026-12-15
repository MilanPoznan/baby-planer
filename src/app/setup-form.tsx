"use client";

import { useActionState } from "react";
import { Field, FormMessage } from "@/components/field";
import { Button } from "@/components/ui/button";
import { messages as m } from "@/i18n";
import { setUpHousehold, type SetupState } from "./actions";

export function SetupForm() {
  const [state, action, pending] = useActionState(setUpHousehold, {} as SetupState);
  const error = (field: keyof NonNullable<SetupState["errors"]>) => {
    const key = state.errors?.[field];
    return key ? m.forms.errors[key] : undefined;
  };
  const value = (field: keyof NonNullable<SetupState["values"]>) => state.values?.[field];

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">{m.setup.title}</h2>
        <p className="text-muted-foreground">{m.setup.intro}</p>
      </div>
      <form action={action} className="flex flex-col gap-4">
        <Field
          id="householdName"
          name="householdName"
          label={m.setup.householdName}
          placeholder={m.setup.householdNamePlaceholder}
          defaultValue={value("householdName")}
          maxLength={60}
          required
          error={error("householdName")}
        />
        <Field
          id="displayName"
          name="displayName"
          label={m.setup.displayName}
          placeholder={m.setup.displayNamePlaceholder}
          defaultValue={value("displayName")}
          autoComplete="given-name"
          maxLength={60}
          required
          error={error("displayName")}
        />
        <Field
          id="babyName"
          name="babyName"
          label={m.setup.babyName}
          defaultValue={value("babyName")}
          maxLength={60}
          required
          error={error("babyName")}
        />
        <Field
          id="birthDate"
          name="birthDate"
          type="date"
          label={m.setup.birthDate}
          defaultValue={value("birthDate")}
          required
          error={error("birthDate")}
        />
        {state.failed ? <FormMessage tone="error">{m.forms.failed}</FormMessage> : null}
        <Button type="submit" disabled={pending} className="h-11 text-base">
          {pending ? m.setup.submitting : m.setup.submit}
        </Button>
      </form>
    </section>
  );
}
