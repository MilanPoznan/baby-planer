"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/field";
import { Button } from "@/components/ui/button";
import { ALLERGEN_STATUSES, ALLERGENS, type Allergen, type AllergenStatus } from "@/domain/enums";
import { messages as m } from "@/i18n";
import { saveAllergens, type AllergenFormState } from "./actions";

export function AllergenForm({
  babyId,
  statuses,
}: {
  babyId: string;
  statuses: Partial<Record<Allergen, AllergenStatus>>;
}) {
  const [state, action, pending] = useActionState(
    saveAllergens.bind(null, babyId),
    {} as AllergenFormState,
  );

  return (
    <form action={action} className="flex flex-col gap-4">
      {ALLERGENS.map((allergen) => (
        <fieldset key={allergen} className="flex flex-col gap-2 rounded-lg border p-3">
          <legend className="px-1 font-medium first-letter:uppercase">
            {m.labels.allergens[allergen]}
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {ALLERGEN_STATUSES.map((status) => (
              <label
                key={status}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-checked:border-primary has-checked:bg-primary/10 has-checked:font-medium"
              >
                <input
                  type="radio"
                  name={allergen}
                  value={status}
                  defaultChecked={(statuses[allergen] ?? "unknown") === status}
                  className="accent-primary"
                />
                {m.labels.allergenStatus[status]}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {state.failed ? <FormMessage tone="error">{m.forms.failed}</FormMessage> : null}
      <Button type="submit" disabled={pending} className="h-11 text-base">
        {pending ? m.allergens.saving : m.allergens.save}
      </Button>
    </form>
  );
}
