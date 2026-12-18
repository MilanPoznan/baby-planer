"use server";

import { redirect } from "next/navigation";
import { setAllergenStatuses } from "@/db/babies";
import { parseAllergenForm } from "@/lib/forms";
import { requireUser } from "@/server/auth";
import { withUser } from "@/server/db";

export type AllergenFormState = { failed?: boolean };

/** Saves all allergen statuses of the baby. Row level security checks the baby is the user's. */
export async function saveAllergens(
  babyId: string,
  _previous: AllergenFormState,
  form: FormData,
): Promise<AllergenFormState> {
  const user = await requireUser(`/babies/${babyId}/allergens`);
  const statuses = parseAllergenForm(form);
  if (!statuses) return { failed: true };
  try {
    await withUser(user, (tx) => setAllergenStatuses(tx, babyId, statuses));
  } catch (error) {
    console.error("saveAllergens failed", error);
    return { failed: true };
  }
  redirect("/");
}
