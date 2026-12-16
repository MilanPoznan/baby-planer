"use server";

import { safeNextPath } from "@/lib/auth-paths";
import { formText, parseEmail, type FieldError } from "@/lib/forms";
import { requestOrigin } from "@/server/origin";
import { createSupabaseServerClient } from "@/server/supabase";

export type LoginState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "invalid"; error: FieldError }
  | { status: "failed"; reason: "rate_limited" | "other" };

/** Sends the magic link. The link opens /auth/confirm, which signs in and continues to `next`. */
export async function sendMagicLink(_previous: LoginState, form: FormData): Promise<LoginState> {
  const email = parseEmail(formText(form, "email"));
  if (!email.ok) return { status: "invalid", error: email.errors.email ?? "invalid_email" };
  const next = safeNextPath(formText(form, "next"));
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: {
      emailRedirectTo: `${await requestOrigin()}/auth/confirm?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) {
    return { status: "failed", reason: error.status === 429 ? "rate_limited" : "other" };
  }
  return { status: "sent", email: email.data };
}
