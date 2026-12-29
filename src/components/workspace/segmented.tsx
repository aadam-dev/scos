import Link from "@/components/workspace/link";
import { cn } from "@/lib/utils";

/**
 * A segmented control of links: a grey track with a raised white pill for the
 * current choice. Used for periods (this semester, last semester) and views.
 * Links, not buttons, so the choice lives in the URL and works without JS.
 */
export function Segmented({ items, label, className }: { items: { href: string; label: string; current?: boolean }[]; label: string; className?: string }) {
  return (
    <nav aria-label={label} className={cn("inline-flex h-8 max-w-full items-center overflow-x-auto [scrollbar-width:none] gap-0.5 rounded-full bg-surface-2 p-0.5", className)}>
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          scroll={false}
          aria-current={i.current ? "page" : undefined}
          className={cn(
            "inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-[0.8125rem] transition-colors duration-150",
            i.current ? "bg-surface font-medium text-ink shadow-[0_1px_2px_oklch(0_0_0/0.08)]" : "text-ink-2 hover:text-ink",
          )}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
