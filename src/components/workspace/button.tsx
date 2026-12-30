import Link from "@/components/workspace/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Workspace buttons. The one primary action is a pill in IOU blue;
 * lighter blue marks links, selection and measures, secondary sits on the surface with a hairline, quiet
 * is text only, danger is for the irreversible.
 */
type Variant = "primary" | "secondary" | "quiet" | "danger";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap max-w-full max-md:shrink-0 max-md:py-1.5 max-md:text-center max-md:whitespace-normal transition-[background-color,border-color,color,box-shadow,transform,opacity] duration-150 ease-out active:scale-[0.97] active:duration-100 disabled:pointer-events-none disabled:opacity-50 select-none [&_svg]:size-3.5";
const variants: Record<Variant, string> = {
  primary: "bg-[var(--btn-bg)] text-[var(--btn-ink)] hover:opacity-90 shadow-[0_1px_2px_oklch(0_0_0/0.12)]",
  secondary: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2",
  quiet: "text-ink-2 hover:text-ink hover:bg-surface-2",
  danger: "bg-neg text-white dark:text-[var(--primary-foreground)] hover:opacity-90",
};
const sizes: Record<Size, string> = {
  sm: "h-8 max-md:h-auto max-md:min-h-10 px-3.5 text-[0.8125rem]",
  md: "h-9 max-md:h-auto max-md:min-h-11 px-4 text-sm",
  lg: "h-11 max-md:h-auto max-md:min-h-11 px-5 text-[0.9375rem]",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cn(base, variants[variant], sizes[size], extra);
}

export function WButton({ variant = "primary", size = "md", className, ...props }: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({ variant = "primary", size = "md", className, children, ...props }: ComponentProps<typeof Link> & { variant?: Variant; size?: Size; children: ReactNode }) {
  // Outside addresses and downloads get a plain link: Next's own would fetch them ahead of time,
  // which made a PDF each time a page with a download button was opened.
  if (typeof props.href === "string" && /^([a-z][a-z0-9+.-]*:|\/api\/)/i.test(props.href)) {
    return (
      <a className={buttonClass(variant, size, className)} href={props.href} target={props.target} rel={props.rel ?? (props.href.startsWith("/") ? undefined : "noopener noreferrer")} aria-label={props["aria-label"]}>
        {children}
      </a>
    );
  }
  return (
    <Link className={buttonClass(variant, size, className)} {...props}>
      {children}
    </Link>
  );
}

/** A small count pill, e.g. beside a section title. */
export function CountPill({ n, tone = "neutral" }: { n: number; tone?: "neutral" | "warn" | "neg" | "brand" }) {
  const t = { neutral: "bg-surface-2 text-ink", warn: "bg-warn-soft text-[color-mix(in_oklch,var(--warn)_58%,var(--ink))]", neg: "bg-neg-soft text-neg", brand: "bg-brand-soft text-brand-strong" }[tone];
  return <span className={cn("num inline-flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-xs font-medium", t)}>{n}</span>;
}
