"use client";

import Link from "@/components/workspace/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { subscribeSignedIn } from "@/lib/supabase/live";

type Incoming = { id: string; title: string; body: string | null; href: string | null };

/**
 * Keeps the workspace current without a reload. A new notification for this
 * person arrives over Supabase Realtime: the page re-renders from the server
 * in place (badges, Home, inbox), and a short notice shows what came in.
 *
 * Nobody loses what they are typing: while a form has unsaved input the page
 * is not refreshed under them; the update waits until the form is sent.
 * A tab coming back into view refreshes once, to catch anything missed.
 */
export function LiveRefresh({ userId }: { userId: string }) {
  const router = useRouter();
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const dirty = useRef(false);
  const waiting = useRef(false);
  const hiddenAt = useRef<number | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const refresh = () => {
      if (dirty.current) {
        waiting.current = true;
        return;
      }
      waiting.current = false;
      router.refresh();
    };

    const channel = supabase
      .channel(`inbox:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` },
        (payload) => {
          const row = payload.new as Incoming;
          setIncoming({ id: row.id, title: row.title, body: row.body, href: row.href });
          refresh();
        },
      );
    const leave = subscribeSignedIn(supabase, channel);

    const onInput = (e: Event) => {
      if ((e.target as HTMLElement | null)?.closest("form")) dirty.current = true;
    };
    const onSent = () => {
      dirty.current = false;
      if (waiting.current) setTimeout(refresh, 600);
    };
    const onVisible = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt.current = Date.now();
      } else if (hiddenAt.current && Date.now() - hiddenAt.current > 30_000) {
        hiddenAt.current = null;
        refresh();
      }
    };

    document.addEventListener("input", onInput, true);
    document.addEventListener("submit", onSent, true);
    document.addEventListener("reset", onSent, true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      leave();
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("submit", onSent, true);
      document.removeEventListener("reset", onSent, true);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, userId]);

  useEffect(() => {
    if (!incoming) return;
    const id = setTimeout(() => setIncoming(null), 7000);
    return () => clearTimeout(id);
  }, [incoming]);

  if (!incoming) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="live-toast fixed inset-x-3 bottom-24 z-50 mx-auto flex max-w-md items-start gap-3 rounded-card border border-line bg-surface p-3.5 shadow-pop md:bottom-6 md:left-auto md:right-6 md:mx-0"
    >
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
        <Bell className="size-4" aria-hidden />
      </span>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className="text-sm font-medium text-ink">{incoming.title}</p>
        {incoming.body ? <p className="line-clamp-2 text-[0.8125rem] text-ink-3">{incoming.body}</p> : null}
        {incoming.href ? (
          <Link href={incoming.href} onClick={() => setIncoming(null)} className="mt-1 text-[0.8125rem] font-medium text-brand hover:underline">
            Open
          </Link>
        ) : null}
      </div>
      <button type="button" onClick={() => setIncoming(null)} aria-label="Dismiss" className="rounded-full p-1 text-ink-3 hover:bg-surface-2 hover:text-ink">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
