import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Workspace buttons. IOU blue is the primary action (DESIGN.md: blue is for
 * action and selection), secondary sits on the surface with a hairline, quiet
 * is text only, danger is for the irreversible.
 */
type Variant = "primary" | "secondary" | "quiet" | "danger";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform,opacity] duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 select-none [&_svg]:size-3.5";
const variants: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-brand-strong shadow-[0_1px_2px_oklch(0_0_0/0.12)] dark:text-[oklch(0.16_0.02_260)]",
  secondary: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2",
  quiet: "text-ink-2 hover:text-ink hover:bg-surface-2",
  danger: "bg-neg text-white hover:opacity-90",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[0.8125rem]",
  md: "h-9 px-3.5 text-sm",
  lg: "h-11 px-5 text-[0.9375rem]",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cn(base, variants[variant], sizes[size], extra);
}

export function WButton({ variant = "primary", size = "md", className, ...props }: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({ variant = "primary", size = "md", className, children, ...props }: ComponentProps<typeof Link> & { variant?: Variant; size?: Size; children: ReactNode }) {
  return (
    <Link className={buttonClass(variant, size, className)} {...props}>
      {children}
    </Link>
  );
}

/** A small count pill, e.g. beside a section title. */
export function CountPill({ n, tone = "neutral" }: { n: number; tone?: "neutral" | "warn" | "neg" | "brand" }) {
  const t = { neutral: "bg-surface-2 text-ink", warn: "bg-warn-soft text-warn", neg: "bg-neg-soft text-neg", brand: "bg-brand-soft text-brand-strong" }[tone];
  return <span className={cn("num inline-flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-xs font-medium", t)}>{n}</span>;
}
