"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import type { GuideStep, GuideTour } from "@/lib/guide";

/**
 * A spotlight over the real interface: one element highlighted, everything else
 * dimmed, and a note saying what the thing is for.
 *
 * Over the live page rather than a slideshow of screenshots, which is what
 * keeps it from going stale. A step whose target is not on the page is skipped
 * rather than pointing at nothing.
 *
 * It never traps anybody. Escape closes it, clicking the dimmed area closes it,
 * and nothing underneath is made inert.
 */

const PAD = 8;

/**
 * Reduced motion turns off the movement between steps, not the tour. Read at
 * the moment it is needed rather than held in state: the spotlight is inline
 * style, so a media query in the stylesheet cannot reach it.
 */
const calm = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** On the step's page exactly: /meetings and /meetings/calendar are different steps. */
function onRoute(pathname: string, route: string) {
  return pathname === route;
}

/**
 * The first copy of a target that is actually on screen. A portal draws its
 * menu twice (the rail on a laptop, the tab bar on a phone) and only one is
 * visible at a time; the hidden one measures as nothing.
 */
function elementFor(target: string): HTMLElement | null {
  if (!target) return null;
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(target)}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width >= 4 && r.height >= 4) return el;
  }
  return null;
}

function boxFor(target: string): Box | null {
  const el = elementFor(target);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 };
}

export function Spotlight({
  tour,
  startAt,
  onClose,
  onProgress,
  onStep,
}: {
  tour: GuideTour;
  startAt: number;
  onClose: () => void;
  onProgress: (stepIndex: number, done: boolean) => void;
  onStep: (stepIndex: number) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [index, setIndex] = useState(() => Math.min(startAt, Math.max(tour.steps.length - 1, 0)));
  const [box, setBox] = useState<Box | null>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const step: GuideStep | undefined = tour.steps[index];

  const close = useCallback(() => {
    onProgress(index, false);
    onClose();
  }, [index, onClose, onProgress]);

  // Find the target, bring it into view, and keep the highlight on it.
  //
  // Polled, not measured once: a single reading catches a sidebar mid-scroll,
  // and requestAnimationFrame is throttled when a page is not painting. A target
  // that is not on the page gives way to the page's heading.
  // The step's page has arrived (or the step has no page of its own).
  const arrived = !step?.route || onRoute(pathname, step.route);

  useEffect(() => {
    // Not there yet, or a note about the whole page: nothing to light (see `lit`).
    if (!step || !arrived || !step.target) return;
    // What is lit: the step's own target, or, when that is not on this page
    // (a sidebar hidden on a phone, a row this person cannot see), the page's
    // heading, or failing both a note in the middle of the screen. Never a
    // silent skip: a tour that quietly gets shorter loses the reader's place.
    let target = step.target;
    let last = "none yet";
    const measure = () => {
      const b = boxFor(target);
      const key = b ? `${b.top}:${b.left}:${b.width}:${b.height}` : "";
      if (key !== last) setBox(b);
      last = key;
      return b;
    };
    const started = Date.now();
    let found = false;

    const first = window.setTimeout(measure, 0);
    // Kept up for as long as the step is open: a page still loading can move
    // the target well after it first appears, and a slow one can take seconds.
    const timer = window.setInterval(() => {
      if (measure()) {
        if (found) return;
        found = true;
        const el = elementFor(target)!;
        const r = el.getBoundingClientRect();
        // Scroll only when it is not already in view, and only as far as
        // needed: centring a sidebar item scrolled the document as well as the
        // rail, and the page jumped under the reader.
        if (r.top < 0 || r.bottom > window.innerHeight) {
          el.scrollIntoView({ block: r.height > window.innerHeight * 0.6 ? "start" : "nearest", behavior: calm() ? "auto" : "smooth" });
        }
      } else if (!found && target !== "page-header" && Date.now() - started > 400 && boxFor("page-header")) {
        target = "page-header";
      }
    }, 120);

    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step, arrived]);

  // Go to the step's page when it is somewhere else. Each app has its own
  // sidebar now, so a step about the leave page has to be on the leave page:
  // its row does not exist anywhere else.
  useEffect(() => {
    if (step?.route && !onRoute(window.location.pathname, step.route)) router.push(step.route);
  }, [step, router]);

  // Have the next page ready, so moving on feels immediate.
  const upcoming = tour.steps[index + 1]?.route;
  useEffect(() => {
    if (upcoming) router.prefetch(upcoming);
  }, [upcoming, router]);

  // The note is what the tour is saying, so focus goes to it on every step.
  useEffect(() => {
    noteRef.current?.focus();
    onStep(index);
  }, [index, onStep]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") setIndex((i) => Math.min(i + 1, tour.steps.length - 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, tour.steps.length]);

  if (!step || typeof document === "undefined") return null;
  // What is lit right now: nothing while the step's page is loading or when the
  // step is about the page as a whole.
  const lit = arrived && step.target ? box : null;

  const last = index === tour.steps.length - 1;
  const next = () => {
    if (last) {
      onProgress(tour.steps.length, true);
      onClose();
      return;
    }
    onProgress(index + 1, false);
    setIndex(index + 1);
  };

  // Where the note sits. Kept inside the viewport whatever the placement says,
  // because a note half off the screen is worse than one on the wrong side.
  const noteStyle: React.CSSProperties = { position: "fixed", width: "min(24rem, calc(100vw - 2rem))", zIndex: 71 };
  // A note beside something wide (a page heading) or on a phone has no room at
  // the side, so it goes above or below instead.
  let placement: GuideStep["placement"] | "foot" = step.placement;
  if (lit && placement !== "center" && (window.innerWidth < 640 || lit.width > window.innerWidth / 2)) {
    // Whichever side has room; under a target taller than the screen, the note
    // sits on the bottom edge rather than off it.
    const room = 270;
    placement = window.innerHeight - (lit.top + lit.height) >= room ? "bottom" : lit.top >= room ? "top" : "foot";
  }
  // Level with the thing it describes: hung from its top, or, in the lower half
  // of the screen, standing on its foot, so a note never runs off the bottom.
  const beside = (b: Box) => {
    if (b.top + b.height / 2 > window.innerHeight / 2) noteStyle.bottom = `max(1rem, calc(100vh - ${b.top + b.height}px))`;
    else noteStyle.top = `max(1rem, ${b.top}px)`;
  };
  if (!lit || placement === "center") {
    noteStyle.top = "50%";
    noteStyle.left = "50%";
    noteStyle.transform = "translate(-50%, -50%)";
  } else if (placement === "foot") {
    noteStyle.bottom = "calc(1rem + env(safe-area-inset-bottom))";
    noteStyle.left = "1rem";
  } else if (placement === "top") {
    noteStyle.bottom = `calc(100vh - ${Math.max(lit.top, 16)}px + 12px)`;
    noteStyle.left = `clamp(1rem, ${lit.left}px, calc(100vw - min(24rem, calc(100vw - 2rem)) - 1rem))`;
  } else if (placement === "left") {
    beside(lit);
    noteStyle.right = `calc(100vw - ${lit.left}px + 12px)`;
  } else if (placement === "right") {
    beside(lit);
    noteStyle.left = `${lit.left + lit.width + 12}px`;
  } else {
    noteStyle.top = `min(${lit.top + lit.height + 12}px, calc(100vh - 17rem))`;
    noteStyle.left = `clamp(1rem, ${lit.left}px, calc(100vw - min(24rem, calc(100vw - 2rem)) - 1rem))`;
  }

  return createPortal(
    <div className="workspace-canvas !bg-transparent">
      {/* The dimming is decorative: everything it says is in the note, which is
          what gets focus and what a screen reader reads. */}
      <div
        aria-hidden
        // No `inset-0` in the class list: the two branches below set their own
        // offsets, and a shorthand in the class fighting longhands in the style
        // is the kind of conflict that resolves differently than you expect.
        className="fixed z-[70]"
        style={
          lit
            ? {
                // One element lit and the rest dimmed, done with a box shadow so
                // there is no second element to keep in sync with the first.
                boxShadow: "0 0 0 100vmax color-mix(in oklab, var(--ink) 62%, transparent)",
                borderRadius: 10,
                top: lit.top,
                left: lit.left,
                width: lit.width,
                height: lit.height,
                right: "auto",
                bottom: "auto",
                outline: "2px solid var(--brand)",
                outlineOffset: 0,
                transition: calm()
                  ? undefined
                  : "top 180ms var(--ease-out), left 180ms var(--ease-out), width 180ms var(--ease-out), height 180ms var(--ease-out)",
              }
            : // Longhands, never `inset`. Going from this branch to the one above,
              // React set top and left and then removed the `inset` shorthand —
              // which cleared them again, and the highlight sat at the corner of
              // the screen at the right size, highlighting nothing.
              { top: 0, left: 0, right: 0, bottom: 0, background: "color-mix(in oklab, var(--ink) 62%, transparent)" }
        }
      />

      <div
        ref={noteRef}
        role="dialog"
        aria-modal="false"
        aria-label={`${tour.title}: step ${index + 1} of ${tour.steps.length}`}
        tabIndex={-1}
        style={noteStyle}
        className="overflow-hidden rounded-card border border-line bg-surface shadow-pop outline-none"
      >
        <div className="h-1 bg-surface-2" aria-hidden>
          <div className="h-full bg-brand transition-[width] duration-300" style={{ width: `${((index + 1) / tour.steps.length) * 100}%` }} />
        </div>
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-medium text-brand">
              {tour.title} <span className="text-ink-3">· {index + 1} of {tour.steps.length}</span>
            </p>
            <button onClick={close} aria-label="Close the tour" className="-m-1.5 rounded-[8px] p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink">
              <X className="size-4" aria-hidden />
            </button>
          </div>

          <h2 className="mt-2 text-lg font-medium tracking-[-0.015em] text-ink">{step.title}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{arrived ? step.body : `Opening ${step.title}…`}</p>

          <div className="mt-5 flex items-center justify-between gap-2">
            <button
              onClick={() => setIndex(Math.max(index - 1, 0))}
              disabled={index === 0}
              className="inline-flex h-9 items-center gap-1 rounded-[10px] px-2.5 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink disabled:invisible"
            >
              <ArrowLeft className="size-4" aria-hidden /> Back
            </button>
            <div className="flex items-center gap-1.5">
              {last ? null : (
                <button onClick={close} className="h-9 rounded-[10px] px-2.5 text-sm text-ink-3 hover:bg-surface-2 hover:text-ink">
                  End tour
                </button>
              )}
              <button
                onClick={next}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--btn-bg)] px-4 text-sm font-medium text-[var(--btn-ink)] hover:opacity-90"
              >
                {last ? "Finish" : "Next"}
                {last ? null : <ArrowRight className="size-4" aria-hidden />}
              </button>
            </div>
          </div>
          <p className="mt-3 hidden text-[11px] text-ink-3 sm:block">Arrow keys move between steps. Escape closes.</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
