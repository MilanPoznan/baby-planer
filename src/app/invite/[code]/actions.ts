"use server";

import { redirect } from "next/navigation";
import { acceptInvite, type InviteError } from "@/db/households";
import { formText, parseDisplayName, type FieldError } from "@/lib/forms";
import { requireUser } from "@/server/auth";
import { withUser } from "@/server/db";

export type AcceptState = { fieldError?: FieldError; inviteError?: InviteError };

/** Joins the household of the invitation, then opens the home screen. */
export async function acceptInviteAction(
  code: string,
  _previous: AcceptState,
  form: FormData,
): Promise<AcceptState> {
  const user = await requireUser(`/invite/${code}`);
  const name = parseDisplayName(formText(form, "displayName"));
  if (!name.ok) return { fieldError: name.errors.displayName ?? "required" };
  const result = await withUser(user, (tx) => acceptInvite(tx, code, name.data));
  if (!result.ok) return { inviteError: result.error };
  redirect("/");
}
