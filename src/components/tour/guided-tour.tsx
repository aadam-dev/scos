"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Button } from "@/components/ui/button";

export type TourStep = {
  id: string;
  title: string;
  body: string;
  /** CSS selector of the element to spotlight. Omit for a centred card with no cut-out. */
  selector?: string;
};

export type TourProgress = {
  stepId: string;
  /** Zero-based index of the step that was showing. */
  index: number;
  total: number;
  /** "step" while navigating, "completed" on the last step's Done, "dismissed" on Escape / skip. */
  event: "step" | "completed" | "dismissed";
};

type Rect = { top: number; left: number; width: number; height: number };

const PAD = 8;

/**
 * Spotlight overlay. Dims the page with a box-shadow cut-out around `step.selector`,
 * Escape (or Skip) closes it, and `onProgress` reports every step change and the final outcome.
 * Rendering is client-side only; persist progress from `onProgress` (e.g. profiles.tour_progress).
 */
export function GuidedTour({
  steps,
  open: openProp,
  storageKey,
  onProgress,
}: {
  steps: TourStep[];
  /** Controlled visibility. When omitted the tour opens on mount unless dismissed in localStorage. */
  open?: boolean;
  /** localStorage key prefix used to remember dismissal in uncontrolled mode. */
  storageKey?: string;
  onProgress?: (progress: TourProgress) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : internalOpen;
  const total = steps.length;
  const step = steps[Math.min(index, total - 1)];

  useEffect(() => {
    if (controlled) return;
    // Storage is read after mount so the server and first client render agree.
    const frame = requestAnimationFrame(() => {
      if (!storageKey || !window.localStorage.getItem(`${storageKey}:done`)) setInternalOpen(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [controlled, storageKey]);

  const finish = useCallback(
    (event: "completed" | "dismissed") => {
      if (!step) return;
      onProgress?.({ stepId: step.id, index, total, event });
      if (storageKey) window.localStorage.setItem(`${storageKey}:done`, "1");
      setInternalOpen(false);
      setIndex(0);
    },
    [index, onProgress, step, storageKey, total],
  );

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(next, total - 1));
      setIndex(clamped);
      const target = steps[clamped];
      if (target) onProgress?.({ stepId: target.id, index: clamped, total, event: "step" });
    },
    [onProgress, steps, total],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish("dismissed");
      else if (event.key === "ArrowRight") goTo(index + 1);
      else if (event.key === "ArrowLeft") goTo(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finish, goTo, index, open]);

  const measure = useCallback(() => {
    if (!step?.selector) return setRect(null);
    const el = document.querySelector(step.selector);
    if (!el) return setRect(null);
    el.scrollIntoView({ block: "center", behavior: "auto" });
    const r = el.getBoundingClientRect();
    setRect({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
  }, [step]);

  useLayoutEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [measure, open]);

  if (!open || !step) return null;

  const last = index >= total - 1;
  const cardStyle: React.CSSProperties = rect
    ? {
        top: Math.min(rect.top + rect.height + 12, window.innerHeight - 220),
        left: Math.max(12, Math.min(rect.left, window.innerWidth - 372)),
      }
    : { top: "50%", left: "50%", transform: "translate(-50%, -50%)" };

  return (
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label="Guided tour">
      {rect ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-xl transition-all duration-200 motion-reduce:transition-none"
          style={{ ...rect, boxShadow: "0 0 0 9999px rgba(10, 16, 28, 0.55)" }}
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 bg-black/55" />
      )}
      <div
        className="workspace-card absolute w-[min(360px,calc(100vw-24px))] space-y-3 p-5"
        style={cardStyle}
      >
        <p className="text-xs tabular-nums text-ink-500">
          Step {index + 1} of {total}
        </p>
        <h2 className="text-lg font-semibold text-ink-900">{step.title}</h2>
        <p className="text-sm text-ink-600">{step.body}</p>
        <div className="flex items-center justify-between gap-2 pt-1">
          <Button type="button" variant="ghost" size="sm" onClick={() => finish("dismissed")}>
            Skip
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" disabled={index === 0} onClick={() => goTo(index - 1)}>
              Back
            </Button>
            <Button type="button" size="sm" onClick={() => (last ? finish("completed") : goTo(index + 1))}>
              {last ? "Done" : "Next"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
