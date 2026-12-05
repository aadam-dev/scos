"use client";

import { Children, isValidElement, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Each item animates for 280ms (see `.page-enter-item` in globals.css). */
const ITEM_MS = 280;
/** A page is fully settled by this point, including the last item's delay. */
const BUDGET_MS = 640;
const MAX_STEP_MS = 70;

type PageEnterProps = {
  children: ReactNode;
  className?: string;
  /** Extra classes applied to each staggered wrapper. */
  itemClassName?: string;
  /** Delay between siblings in ms. Clamped so the page settles in < 700ms. */
  stepMs?: number;
  /** Offset before the first child starts (e.g. a beat behind the main column). */
  startMs?: number;
  as?: "div" | "section" | "main";
};

/**
 * Builds a page in reading order: header first, then each section ~70ms after the
 * one before, rising 6px as it fades in. Content that stays mounted never replays.
 *
 * Motion is CSS-driven so server-rendered HTML is visible on first paint and
 * `prefers-reduced-motion: reduce` removes the animation and every delay
 * (nothing ever waits to appear).
 */
export function PageEnter({
  children,
  className,
  itemClassName,
  stepMs = MAX_STEP_MS,
  startMs = 0,
  as: Tag = "div",
}: PageEnterProps) {
  const items = Children.toArray(children);
  const count = items.length;
  const available = Math.max(0, BUDGET_MS - ITEM_MS - startMs);
  const step = count > 1 ? Math.min(stepMs, available / (count - 1)) : 0;

  return (
    <Tag className={className}>
      {items.map((child, index) => {
        const style = {
          "--enter-i": index,
          "--enter-step": `${Math.round(step)}ms`,
          ...(startMs ? { animationDelay: `calc(${startMs}ms + var(--enter-i) * var(--enter-step))` } : null),
        } as CSSProperties;
        return (
          <div
            key={isValidElement(child) && child.key != null ? child.key : index}
            className={cn("page-enter-item", itemClassName)}
            style={style}
          >
            {child}
          </div>
        );
      })}
    </Tag>
  );
}
