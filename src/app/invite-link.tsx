"use client";

import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { messages as m } from "@/i18n";

const noSubscription = () => () => {};

/**
 * Whether the browser has a Share sheet. False on the server and during hydration, so the
 * server HTML and the first browser render match; the button appears right after.
 */
function useCanShare(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => typeof navigator.share === "function",
    () => false,
  );
}

/** An invitation link with Copy and, on phones, the system Share sheet (Viber, WhatsApp…). */
export function InviteLink({ url, validUntil }: { url: string; validUntil: string }) {
  const [copied, setCopied] = useState(false);
  const canShare = useCanShare();

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3">
      <code className="text-sm break-all">{url}</code>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {m.household.invite.validUntil(validUntil)}
        </span>
        <div className="flex gap-2">
          {canShare ? (
            <Button
              variant="outline"
              className="h-9"
              onClick={() =>
                navigator.share({ text: m.household.invite.shareText, url }).catch(() => {})
              }
            >
              {m.household.invite.share}
            </Button>
          ) : null}
          <Button variant="outline" className="h-9" onClick={copy}>
            {copied ? m.household.invite.copied : m.household.invite.copy}
          </Button>
        </div>
      </div>
    </li>
  );
}
