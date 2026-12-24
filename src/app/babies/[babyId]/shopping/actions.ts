"use server";

import { refresh } from "next/cache";
import {
  addManualShoppingItem,
  deleteShoppingItem,
  setShoppingItemChecked,
  syncShoppingList,
} from "@/db/shopping";
import { messages as m } from "@/i18n";
import { formText, parseShoppingLabel } from "@/lib/forms";
import { isUuid } from "@/lib/params";
import { requireUser } from "@/server/auth";
import { withUser } from "@/server/db";

/** What a shopping list form reports back. */
export type ShoppingActionState = { error?: string; value?: string };

type Tx = Parameters<Parameters<typeof withUser>[1]>[0];

const shoppingPath = (babyId: string, weekStart: string) =>
  `/babies/${babyId}/shopping?week=${weekStart}`;

/**
 * Bound arguments come from the browser and can be changed there: ids are checked here,
 * row level security checks that the list belongs to the user's household.
 */
async function change(
  babyId: string,
  weekStart: string,
  ids: readonly string[],
  name: string,
  write: (tx: Tx, userId: string) => Promise<unknown>,
): Promise<ShoppingActionState> {
  const user = await requireUser(shoppingPath(babyId, weekStart));
  if (!ids.every(isUuid)) return { error: m.shopping.failed };
  try {
    await withUser(user, (tx) => write(tx, user.id));
  } catch (error) {
    console.error(`${name} failed`, error);
    return { error: m.shopping.failed };
  }
  refresh();
  return {};
}

export async function checkShoppingItem(
  babyId: string,
  weekStart: string,
  itemId: string,
  checked: boolean,
): Promise<ShoppingActionState> {
  if (typeof checked !== "boolean") return { error: m.shopping.failed };
  return change(babyId, weekStart, [itemId], "checkShoppingItem", (tx, userId) =>
    setShoppingItemChecked(tx, itemId, checked, userId),
  );
}

/** Removes a manual item or a line the plan no longer needs (others are refused). */
export async function removeShoppingItem(
  babyId: string,
  weekStart: string,
  itemId: string,
): Promise<ShoppingActionState> {
  return change(babyId, weekStart, [itemId], "removeShoppingItem", (tx) =>
    deleteShoppingItem(tx, itemId),
  );
}

export async function addShoppingItem(
  babyId: string,
  weekStart: string,
  planId: string,
  _previous: ShoppingActionState,
  form: FormData,
): Promise<ShoppingActionState> {
  const value = formText(form, "label");
  const label = parseShoppingLabel(value);
  if (!label.ok) return { error: m.forms.errors[label.errors.label!], value };
  const result = await change(babyId, weekStart, [planId], "addShoppingItem", (tx) =>
    addManualShoppingItem(tx, planId, { label: label.data }),
  );
  return result.error ? { ...result, value } : {};
}

/** Builds the list of a plan made before lists existed (later plans get theirs automatically). */
export async function buildShoppingList(
  babyId: string,
  weekStart: string,
  planId: string,
): Promise<ShoppingActionState> {
  return change(babyId, weekStart, [planId], "buildShoppingList", (tx) =>
    syncShoppingList(tx, planId),
  );
}
