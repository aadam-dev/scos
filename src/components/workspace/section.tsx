import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A chapter of a page: a tinted panel carries the heading and holds the content
 * on a white card, so the structure reads without heavy borders (Mirepa D114).
 *
 * `index` numbers the chapter ("01 Approvals") when a page reads as a sequence.
 */
export function Section({
  id,
  index,
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  id?: string;
  index?: number;
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={title && headingId ? headingId : undefined}
      className={cn("enter mt-4 grid scroll-mt-20 grid-cols-[minmax(0,1fr)] content-start gap-1.5 rounded-panel bg-panel p-1.5", className)}
    >
      {title || actions ? (
        <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 px-4 pt-3 pb-1.5 sm:px-5">
          <div className="grid gap-0.5">
            {title ? (
              <h2 id={headingId} className="flex items-baseline gap-2.5 text-[1.0625rem] font-medium tracking-[-0.01em] text-ink">
                {index !== undefined ? (
                  <span className="num text-[0.8125rem] font-normal text-ink-3">{String(index).padStart(2, "0")}</span>
                ) : null}
                {title}
              </h2>
            ) : null}
            {description ? <p className="max-w-[72ch] text-[0.8125rem] text-ink-3">{description}</p> : null}
          </div>
          {actions ? <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div data-card className={cn("grid grid-cols-[minmax(0,1fr)] gap-4 rounded-card bg-surface p-4 shadow-card sm:p-5", bodyClassName)}>
        {children}
      </div>
    </section>
  );
}

/** The body of a page made of sections: the same gutters on every page. */
export function Sections({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid grid-cols-[minmax(0,1fr)]", className)}>{children}</div>;
}

/** Two columns: the work on the left, the person or context on the right. Stacks on a phone. */
export function TwoColumn({ main, side, sideFirstOnMobile = false, className }: { main: ReactNode; side: ReactNode; sideFirstOnMobile?: boolean; className?: string }) {
  return (
    <div className={cn("grid gap-x-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]", className)}>
      <div className="grid min-w-0 content-start">{main}</div>
      <aside className={cn("grid min-w-0 content-start", sideFirstOnMobile && "order-first xl:order-none")}>{side}</aside>
    </div>
  );
}

/** A heading inside a section, for a section that holds more than one list. */
export function SubHeading({ icon, children, count, action }: { icon?: ReactNode; children: ReactNode; count?: number; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-ink [&_svg]:size-4 [&_svg]:text-ink-3">
        {icon}
        {children}
        {count !== undefined ? <span className="num font-normal text-ink-3">{count}</span> : null}
      </h3>
      {action}
    </div>
  );
}
