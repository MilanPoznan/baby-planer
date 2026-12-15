"use server";

import { refresh } from "next/cache";
import { createInvite, setUpMyHousehold } from "@/db/households";
import { formText, parseSetupForm, type FieldError, type SetupField } from "@/lib/forms";
import { localDateIn } from "@/lib/local-date";
import { requireUser } from "@/server/auth";
import { withUser } from "@/server/db";

/** Households start in Serbia; the time zone can become a setting later. */
const DEFAULT_TIME_ZONE = "Europe/Belgrade";

export type SetupState = {
  errors?: Partial<Record<SetupField, FieldError>>;
  failed?: boolean;
  values?: Partial<Record<SetupField, string>>;
};

/** First visit: household (the user as owner) and the baby. */
export async function setUpHousehold(_previous: SetupState, form: FormData): Promise<SetupState> {
  const user = await requireUser("/");
  const values = {
    householdName: formText(form, "householdName"),
    displayName: formText(form, "displayName"),
    babyName: formText(form, "babyName"),
    birthDate: formText(form, "birthDate"),
  };
  const parsed = parseSetupForm(values, localDateIn(new Date(), DEFAULT_TIME_ZONE));
  if (!parsed.ok) return { errors: parsed.errors, values };
  try {
    await withUser(user, (tx) => setUpMyHousehold(tx, parsed.data));
  } catch (error) {
    console.error("setUpHousehold failed", error);
    return { failed: true, values };
  }
  refresh();
  return {};
}

/** A new invitation link (7 days, one person). Row level security checks membership. */
export async function createInviteLink(householdId: string): Promise<void> {
  const user = await requireUser("/");
  await withUser(user, (tx) => createInvite(tx, householdId, user.id));
  refresh();
}
