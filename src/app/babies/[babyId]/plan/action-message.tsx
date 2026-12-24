import { FormMessage } from "@/components/field";
import type { PlanActionState } from "./actions";

/** The message a plan button reports back: error or confirmation, with optional lines under it. */
export function ActionMessage({ state }: { state: PlanActionState }) {
  const text = state.error ?? state.info;
  if (!text) return null;
  return (
    <div className="flex flex-col gap-1">
      <FormMessage tone={state.error ? "error" : "info"}>{text}</FormMessage>
      {state.details && state.details.length > 0 ? (
        <div className="flex flex-col gap-1 text-sm">
          {state.detailsTitle ? <p className="font-medium">{state.detailsTitle}</p> : null}
          <ul className="flex list-disc flex-col gap-1 pl-5 text-muted-foreground">
            {state.details.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
