"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ArrowRight, Check, Compass, Map as MapIcon, Play, RotateCcw, X } from "lucide-react";
import { saveGuideProgress } from "@/actions/tour";
import { AppArt, toneOf } from "@/components/layout/app-art";
import { locate, type AppKey, type ShellApp } from "@/lib/apps";
import { explainPage, type GuideTour } from "@/lib/guide";
import { Spotlight } from "./spotlight";
import { cn } from "@/lib/utils";

/**
 * The guide: a welcome for someone new, a button that is always in the corner,
 * and a panel listing every tour this person can take, ticked off as they go.
 *
 * It lives in the shell, which stays mounted between pages, because a tour opens
 * pages as it goes. The place reached is kept in the browser; finished tours are
 * also saved on the account, so they stay ticked on another device.
 */

const DONE_KEY = (id: string) => `scos.guide.done:${id}`;
const PLACE_KEY = (id: string) => `scos.guide.place:${id}`;
const WELCOMED_KEY = (id: string) => `scos.guide.welcomed:${id}`;
/** The tour open in this tab, so a full page load picks it up where it was. */
const RUNNING_KEY = (id: string) => `scos.guide.running:${id}`;
/** "Don't show this again", for every account in this browser. */
export const WELCOME_OFF_KEY = "scos.guide.welcome";

const subscribers = new Set<() => void>();
const NONE: string[] = [];
let cache: { key: string; raw: string | null; value: string[] } = { key: "", raw: null, value: NONE };

function readDone(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (cache.key === key && cache.raw === raw) return cache.value;
    const value = raw ? (JSON.parse(raw) as string[]) : NONE;
    cache = { key, raw, value };
    return value;
  } catch {
    return NONE;
  }
}

function readPlaces(userId: string): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(PLACE_KEY(userId)) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

function record(userId: string, slug: string, step: number, done: boolean) {
  if (slug === "page") return;
  try {
    localStorage.setItem(PLACE_KEY(userId), JSON.stringify({ ...readPlaces(userId), [slug]: done ? 0 : step }));
    const list = readDone(DONE_KEY(userId));
    if (done && !list.includes(slug)) localStorage.setItem(DONE_KEY(userId), JSON.stringify([...list, slug]));
  } catch {
    /* storage unavailable: the tour still runs */
  }
  for (const notify of subscribers) notify();
  if (done) void saveGuideProgress(slug);
}

export interface GuideProps {
  userId: string;
  firstName: string;
  roleLabel: string;
  demo: boolean;
  tours: GuideTour[];
  /** Tours finished on any device, from the account. */
  finishedOnAccount: string[];
}

export function GuideDock({ userId, firstName, roleLabel, demo, tours, finishedOnAccount, apps }: GuideProps & { apps: ShellApp[] }) {
  const pathname = usePathname();
  const local = useSyncExternalStore(
    (cb) => {
      subscribers.add(cb);
      return () => subscribers.delete(cb);
    },
    () => readDone(DONE_KEY(userId)),
    () => NONE,
  );
  const isDone = (slug: string) => local.includes(slug) || finishedOnAccount.includes(slug);
  const [open, setOpen] = useState(false);
  const [welcoming, setWelcoming] = useState(false);
  const [running, setRunning] = useState<{ tour: GuideTour; startAt: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const finishedBefore = finishedOnAccount.length > 0;
  const atHome = pathname === "/dashboard";

  useEffect(() => {
    try {
      const kept = JSON.parse(sessionStorage.getItem(RUNNING_KEY(userId)) ?? "null") as { slug: string; step: number } | null;
      const tour = kept && tours.find((t) => t.slug === kept.slug);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser storage is only readable after mount
      if (kept && tour) setRunning((now) => now ?? { tour, startAt: Math.min(kept.step, tour.steps.length - 1) });
    } catch {
      /* storage unavailable: the tour simply does not resume */
    }
  }, [tours, userId]);

  // New people are welcomed once, on Home only: never over a page someone is
  // working on. In the demo it is once per visit, so each
  // person the workspace is shown to gets it.
  useEffect(() => {
    if (!atHome || !tours.length || (!demo && finishedBefore)) return;
    try {
      if (localStorage.getItem(WELCOME_OFF_KEY) === "off") return;
      const store = demo ? sessionStorage : localStorage;
      if (store.getItem(WELCOMED_KEY(userId))) return;
      store.setItem(WELCOMED_KEY(userId), "1");
    } catch {
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser storage is only readable after mount
    setWelcoming(true);
  }, [atHome, demo, finishedBefore, tours.length, userId]);

  useEffect(() => {
    if (!open && !welcoming) return;
    if (open) panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setWelcoming(false);
      setOpen(false);
      buttonRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, welcoming]);

  function begin(tour: GuideTour) {
    setOpen(false);
    setWelcoming(false);
    // Someone already in a tour needs no welcome: it would open over the tour on Home.
    try {
      (demo ? sessionStorage : localStorage).setItem(WELCOMED_KEY(userId), "1");
    } catch {
      /* storage unavailable: the check beside the welcome still holds */
    }
    setRunning({ tour, startAt: isDone(tour.slug) ? 0 : Math.min(readPlaces(userId)[tour.slug] ?? 0, tour.steps.length - 1) });
  }

  // Stable: the spotlight's measuring loop depends on these.
  const slug = running?.tour.slug;
  const onClose = useCallback(() => {
    setRunning(null);
    try {
      sessionStorage.removeItem(RUNNING_KEY(userId));
    } catch {
      /* ignore */
    }
  }, [userId]);
  const onStep = useCallback(
    (step: number) => {
      if (!slug || slug === "page") return;
      try {
        sessionStorage.setItem(RUNNING_KEY(userId), JSON.stringify({ slug, step }));
      } catch {
        /* ignore */
      }
    },
    [slug, userId],
  );
  const onProgress = useCallback(
    (step: number, done: boolean) => {
      if (!slug) return;
      record(userId, slug, step, done);
      if (done && slug !== "page") setOpen(true);
    },
    [slug, userId],
  );

  if (!tours.length) return null;

  const here = locate(apps, pathname).destination;
  const thisPage = explainPage(tours, here?.href ?? null);
  const finished = tours.filter((t) => isDone(t.slug)).length;
  const upNext = tours.find((t) => !isDone(t.slug));
  const pct = Math.round((finished / tours.length) * 100);
  const first = tours[0]!;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-tour="guide"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="guide-panel"
        className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[45] inline-flex h-10 items-center gap-2 rounded-full bg-surface pr-3 pl-3 text-sm font-medium text-ink shadow-pop ring-1 ring-line transition-transform duration-150 hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 md:right-7 md:bottom-7 print:hidden"
      >
        <Compass className="size-4 text-brand" aria-hidden />
        Guide
        {finished < tours.length ? (
          <span className="num rounded-full bg-brand-soft px-1.5 text-[11px] leading-5 text-brand-strong">
            {tours.length - finished}
            <span className="sr-only"> tours left</span>
          </span>
        ) : (
          <Check className="size-3.5 text-pos" aria-label="All tours finished" />
        )}
      </button>

      {open ? (
        <div
          id="guide-panel"
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-label="Guide"
          className="panel-in fixed right-4 bottom-[calc(8.25rem+env(safe-area-inset-bottom))] z-[60] grid max-h-[min(36rem,calc(100dvh-10rem))] w-[min(24rem,calc(100vw-2rem))] grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-panel bg-surface shadow-pop ring-1 ring-line outline-none md:right-7 md:bottom-[5rem] print:hidden"
        >
          <div className="grid gap-3 border-b border-line p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[1.0625rem] font-medium tracking-[-0.01em] text-ink">Your guide</p>
                <p className="num text-xs text-ink-3">
                  {finished} of {tours.length} tours done
                </p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close the guide" className="-m-1.5 rounded-full p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink">
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${pct}%` }} />
            </div>
            {upNext ? (
              <button type="button" onClick={() => begin(upNext)} className="inline-flex h-10 items-center justify-between gap-2 rounded-full bg-[var(--btn-bg)] px-4 text-sm font-medium text-[var(--btn-ink)] hover:opacity-90">
                <span className="truncate">{finished ? `Next: ${upNext.title}` : `Begin with ${upNext.title}`}</span>
                <ArrowRight className="size-4 shrink-0" aria-hidden />
              </button>
            ) : (
              <p className="rounded-control bg-pos-soft px-4 py-2.5 text-sm text-ink">You have seen every app. Replay any tour below.</p>
            )}
            {thisPage ? (
              <button type="button" onClick={() => begin(thisPage)} className="inline-flex w-fit items-center gap-2 text-left text-sm font-medium text-brand hover:underline">
                <MapIcon className="size-4" aria-hidden /> Explain this page
              </button>
            ) : null}
          </div>

          <ul role="list" className="grid content-start gap-0.5 overflow-y-auto p-2">
            {tours.map((tour) => {
              const done = isDone(tour.slug);
              const app = apps.find((a) => tour.slug === `app-${a.key}`);
              const tone = toneOf(app?.hue ?? 257);
              return (
                <li key={tour.slug} className={tone.className} style={tone.style}>
                  <button type="button" onClick={() => begin(tour)} className="group flex w-full items-center gap-3 rounded-[12px] p-2 text-left hover:bg-surface-2">
                    <span className="relative h-10 w-14 shrink-0 overflow-hidden rounded-control">
                      <AppArt app={(app?.key ?? "home") as AppKey} className="absolute inset-0 size-full" />
                    </span>
                    <span className="grid min-w-0 flex-1">
                      <span className="truncate text-sm font-medium text-ink">{tour.title}</span>
                      <span className="num truncate text-xs text-ink-3">
                        {tour.steps.length} {tour.steps.length === 1 ? "step" : "steps"}
                      </span>
                    </span>
                    <span className={cn("grid size-7 shrink-0 place-items-center rounded-full", done ? "bg-pos-soft text-pos" : "text-ink-3")}>
                      {done ? (
                        <>
                          <Check className="size-3.5 group-hover:hidden" aria-hidden />
                          <RotateCcw className="hidden size-3.5 group-hover:block" aria-hidden />
                          <span className="sr-only">Done. Replay</span>
                        </>
                      ) : (
                        <Play className="size-3.5" aria-hidden />
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {welcoming && atHome && !running ? (
        <div className="veil-in fixed inset-0 z-[72] grid place-items-center bg-[color-mix(in_oklab,var(--ink)_50%,transparent)] p-4 print:hidden">
          <div role="dialog" aria-modal="true" aria-labelledby="guide-welcome-title" className="panel-in w-full max-w-md overflow-hidden rounded-panel bg-surface shadow-pop">
            <div className="feature-card grid gap-3 px-6 pt-7 pb-6">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-1 text-xs">
                <Compass className="size-3.5" aria-hidden /> {roleLabel}
              </span>
              <h2 id="guide-welcome-title" className="text-[1.75rem] leading-tight font-normal tracking-[-0.03em]">
                Welcome{firstName ? `, ${firstName}` : ""}
              </h2>
              <p className="text-sm leading-relaxed text-white/85">
                {demo ? "This is a demonstration, so everything here is made up. " : ""}
                Want a quick look round? The first tour takes about a minute and opens the real pages as it goes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 p-5">
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.setItem(WELCOME_OFF_KEY, "off");
                  } catch {
                    /* ignore */
                  }
                  setWelcoming(false);
                }}
                className="mr-auto text-xs text-ink-3 underline-offset-2 hover:text-ink hover:underline"
              >
                Don&apos;t show this again
              </button>
              <button type="button" onClick={() => setWelcoming(false)} className="h-10 rounded-full px-4 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
                Not now
              </button>
              <button type="button" autoFocus onClick={() => begin(first)} className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--btn-bg)] px-4 text-sm font-medium text-[var(--btn-ink)] hover:opacity-90">
                Show me round <ArrowRight className="size-4" aria-hidden />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {running ? <Spotlight key={running.tour.slug} tour={running.tour} startAt={running.startAt} onClose={onClose} onProgress={onProgress} onStep={onStep} /> : null}
    </>
  );
}
