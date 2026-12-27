"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { subscribeSignedIn } from "@/lib/supabase/live";

/**
 * Re-renders the page when anything in this Awareness cycle changes (a member adds
 * evidence, a section is saved, a report is submitted). The signal carries no
 * content, only "committee X changed", so officers never receive draft text.
 *
 * Refreshes wait while someone is typing, and are batched so a burst of autosaves
 * causes one refresh.
 */
export function AwarenessLive({ cycleId, committeeId }: { cycleId: string; committeeId?: string }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pending = false;

    const typing = () => {
      const el = document.activeElement as HTMLElement | null;
      return Boolean(el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)));
    };
    const flush = () => {
      timer = null;
      if (typing() || document.querySelector("[data-live-hold]")) {
        pending = true;
        return;
      }
      pending = false;
      router.refresh();
    };
    const schedule = () => {
      if (!timer) timer = setTimeout(flush, 1500);
    };
    const onBlur = () => {
      if (pending) schedule();
    };

    const channel = supabase
      .channel(`awareness-live:${cycleId}:${committeeId ?? "all"}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "awareness_pings",
          filter: committeeId ? `committee_id=eq.${committeeId}` : `cycle_id=eq.${cycleId}`,
        },
        schedule,
      );
    const leave = subscribeSignedIn(supabase, channel);

    document.addEventListener("focusout", onBlur, true);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("focusout", onBlur, true);
      leave();
    };
  }, [router, cycleId, committeeId]);

  return null;
}
