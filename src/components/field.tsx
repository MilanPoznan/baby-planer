import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";

/** A labelled text input with its error message underneath (mobile-sized). */
export function Field({
  label,
  error,
  id,
  ...input
}: ComponentProps<"input"> & { id: string; label: string; error?: string | undefined }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...input}
      />
      {error ? (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** A form-level message (error or confirmation). */
export function FormMessage({ tone, children }: { tone: "error" | "info"; children: string }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={
        tone === "error"
          ? "rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
          : "rounded-lg bg-muted px-3 py-2 text-sm"
      }
    >
      {children}
    </p>
  );
}
