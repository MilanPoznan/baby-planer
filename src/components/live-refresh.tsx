"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Keeps a shared screen (plan, shopping list) fresh for both parents: reloads its server data
 * every few seconds while the page is visible, and at once when the app comes back to the front.
 * Instant updates (Supabase Realtime) can replace this once the app is online.
 */
export function LiveRefresh({ seconds = 10 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(refreshIfVisible, seconds * 1000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [router, seconds]);
  return null;
}
