import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * What happened to a record, in order. Horizontal where there is room (an Awareness
 * report's stages read left to right) and a vertical list on a phone. `current` marks
 * where the record is now; steps after it are drawn as not yet reached.
 */
export interface TimelineStep {
  label: string;
  date?: string;
  detail?: ReactNode;
  tone?: "pos" | "neg" | "warn" | "brand";
  current?: boolean;
}

const dot: Record<NonNullable<TimelineStep["tone"]>, string> = {
  pos: "bg-pos",
  neg: "bg-neg",
  warn: "bg-warn",
  brand: "bg-brand",
};

export function Timeline({ steps, label, orientation = "auto", className }: { steps: TimelineStep[]; label: string; orientation?: "auto" | "vertical"; className?: string }) {
  const currentAt = steps.findIndex((s) => s.current);
  // "auto" turns horizontal from md; "vertical" stays a list (a drawer is narrow at any screen size).
  const h = orientation === "auto";
  return (
    <ol aria-label={label} className={cn("grid gap-4", h && "md:auto-cols-fr md:grid-flow-col md:gap-0", className)}>
      {steps.map((s, i) => {
        const future = currentAt >= 0 && i > currentAt;
        return (
          <li key={`${s.label}-${i}`} aria-current={s.current ? "step" : undefined} className={cn("relative grid grid-cols-[1rem_1fr] gap-x-3", h && "md:grid-cols-1 md:gap-y-2 md:pr-4")}>
            {/* the rail: down the side on a phone, along the top from md */}
            {i < steps.length - 1 ? (
              <span
                aria-hidden
                className={cn(
                  "absolute top-4 bottom-[-1rem] left-[0.4375rem] w-px",
                  h && "md:top-[0.4375rem] md:right-0 md:bottom-auto md:left-4 md:h-px md:w-auto",
                  future || (currentAt >= 0 && i >= currentAt) ? "bg-line" : "bg-line-strong",
                )}
              />
            ) : null}
            <span
              aria-hidden
              className={cn(
                "relative z-10 mt-1 size-[0.875rem] rounded-full ring-4 ring-surface",
                h && "md:mt-0",
                future ? "border border-line-strong bg-surface" : dot[s.tone ?? "brand"],
                s.current && "outline-2 outline-offset-2 outline-[var(--focus)]",
              )}
            />
            <div className="grid gap-0.5">
              {s.date ? <span className="num text-[0.6875rem] text-ink-3">{s.date}</span> : null}
              <span className={cn("text-[0.8125rem] font-medium", future ? "text-ink-3" : "text-ink")}>{s.label}</span>
              {s.detail ? <span className="text-xs text-ink-3">{s.detail}</span> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
