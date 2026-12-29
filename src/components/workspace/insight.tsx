import Link from "@/components/workspace/link";
import type { ReactNode } from "react";
import { AlertTriangle, ArrowRight, CircleCheck, Lightbulb } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A finding: a headline, the figure behind it, one sentence of cause and one
 * way in. It must say where it came from. With no `source` it renders nothing,
 * so an insight cannot be written by hand into a page and passed off as
 * analysis: it comes from a computed rule (`source.kind = "rule"`, naming the
 * rule), never from hand-written copy.
 */

type Tone = "attention" | "positive" | "neutral";
const tones: Record<Tone, { box: string; icon: typeof Lightbulb; iconClass: string; figure: string }> = {
  attention: {
    box: "bg-warn-tint/70",
    icon: AlertTriangle,
    iconClass: "text-warn",
    figure: "text-ink",
  },
  positive: {
    box: "bg-pos-tint/70",
    icon: CircleCheck,
    iconClass: "text-pos",
    figure: "text-ink",
  },
  neutral: {
    box: "bg-brand-tint/70",
    icon: Lightbulb,
    iconClass: "text-brand",
    figure: "text-ink",
  },
};

export interface InsightSource {
  kind: "rule";
  /** The rule's name, e.g. "Active member threshold". */
  label: string;
  href?: string;
}

export function Insight({
  headline,
  figure,
  children,
  action,
  source,
  tone = "neutral",
  className,
}: {
  headline: string;
  figure?: ReactNode;
  children?: ReactNode;
  action?: { label: string; href: string };
  source: InsightSource | null | undefined;
  tone?: Tone;
  className?: string;
}) {
  if (!source) return null;
  const t = tones[tone];
  const Icon = t.icon;
  // The feature card: IOU blue deepening into teal, a frosted label, the
  // figure large and light, then the finding and one way in. One per screen.
  return (
    <aside className={cn("feature-card relative grid content-start gap-3 overflow-hidden rounded-[22px] p-5 shadow-card sm:p-6", className)}>
      <p className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
        <Icon className="size-3.5" aria-hidden />
        {headline}
      </p>
      {figure ? <p className="text-[3rem] leading-none font-light tracking-[-0.04em] tabular-nums">{figure}</p> : null}
      {children ? <p className="max-w-[34ch] text-[1.0625rem] leading-snug font-medium text-white">{children}</p> : null}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        {action ? (
          <Link href={action.href} className="inline-flex h-8 items-center gap-1 rounded-full bg-white px-3.5 text-[0.8125rem] font-medium text-[oklch(0.25_0.08_260)] shadow-sm hover:bg-white/90">
            {action.label} <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        ) : (
          <span />
        )}
        <span className="text-[0.6875rem] text-white/65">
          Rule:{" "}
          {source.href ? (
            <Link href={source.href} className="underline decoration-dotted underline-offset-2 hover:text-white">
              {source.label}
            </Link>
          ) : (
            source.label
          )}
        </span>
      </div>
      <span className="sr-only">{tone === "attention" ? "Needs attention." : tone === "positive" ? "Good news." : ""}</span>
    </aside>
  );
}
