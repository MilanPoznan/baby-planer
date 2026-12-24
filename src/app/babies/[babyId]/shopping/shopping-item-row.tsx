"use client";

import { X } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { ShoppingRow } from "@/db/shopping";
import { messages as m } from "@/i18n";
import { formatAmount } from "@/i18n/format";
import { cn } from "@/lib/utils";
import { checkShoppingItem, removeShoppingItem } from "./actions";

/** One line of the list: a big checkbox row; manual and no-longer-needed lines can be removed. */
export function ShoppingItemRow({
  item,
  babyId,
  weekStart,
}: {
  item: ShoppingRow;
  babyId: string;
  weekStart: string;
}) {
  // The tick shows at once; the server confirms it (and the other parent sees it) right after.
  const [checked, setChecked] = useOptimistic(item.checked);
  const [removing, startRemove] = useTransition();
  const [, startCheck] = useTransition();
  const amount = item.unit === null ? null : formatAmount(item.displayAmount, item.unit);
  const removable = item.source === "manual" || item.noLongerNeeded;

  return (
    <li className={cn("flex items-center gap-1", removing && "opacity-50")}>
      <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 py-1">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => {
            const next = event.target.checked;
            startCheck(async () => {
              setChecked(next);
              await checkShoppingItem(babyId, weekStart, item.id, next);
            });
          }}
          className="size-5 shrink-0 accent-primary"
        />
        <span className={cn("flex-1", checked && "text-muted-foreground line-through")}>
          {item.name}
        </span>
        {amount ? (
          <span className={cn("shrink-0 text-sm text-muted-foreground", checked && "line-through")}>
            {amount}
          </span>
        ) : null}
      </label>
      {removable ? (
        <Button
          type="button"
          variant="ghost"
          disabled={removing}
          aria-label={m.shopping.remove(item.name)}
          title={m.shopping.remove(item.name)}
          className="size-10"
          onClick={() =>
            startRemove(async () => {
              await removeShoppingItem(babyId, weekStart, item.id);
            })
          }
        >
          <X className="text-muted-foreground" />
        </Button>
      ) : null}
    </li>
  );
}
