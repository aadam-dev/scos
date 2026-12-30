import Link from "@/components/workspace/link";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The top of a page. `back` is the way out of a record: the list it came from,
 * always in the same place above the title.
 */
export function PageHeader({
  title,
  description,
  actions,
  meta,
  back,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  back?: { href: string; label: string };
  className?: string;
}) {
  return (
    <div data-tour="page-header" className={cn("enter-head flex flex-wrap items-end justify-between gap-4 pb-1", className)}>
      <div className="grid min-w-0 gap-1">
        {back || meta ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
            {back ? (
              <Link href={back.href} className="inline-flex items-center gap-1 py-1 hover:text-ink">
                <ArrowLeft className="size-3.5" aria-hidden /> {back.label}
              </Link>
            ) : null}
            {back && meta ? <span aria-hidden>·</span> : null}
            {meta}
          </div>
        ) : null}
        <h1 className="text-[1.875rem] leading-tight font-normal tracking-[-0.03em] text-ink sm:text-[2.25rem]">{title}</h1>
        {description ? <p className="max-w-[72ch] text-ink-2">{description}</p> : null}
      </div>
      {actions ? <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** A bounded object in the same anatomy as Section, for forms and side panels. */
export function Panel({ title, action, children, className, id }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn("scroll-mt-20 rounded-panel bg-panel p-1.5", className)}>
      {title ? (
        <div className="flex items-center justify-between gap-3 px-3.5 pt-2 pb-2.5">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {action}
        </div>
      ) : null}
      <div className="overflow-hidden rounded-card bg-surface shadow-card">{children}</div>
    </section>
  );
}
