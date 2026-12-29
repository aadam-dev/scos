import Link from "@/components/workspace/link";
import type { ReactNode } from "react";
import { RotateCw } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Empty, loading and error states for one section. A section that has nothing,
 * is still loading or failed keeps its place and its height, so the rest of the
 * page does not jump and one failure never blanks the whole screen.
 */

export function EmptyState({ icon, title, children, action, className }: { icon?: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start gap-3 rounded-[10px] bg-surface-2/60 px-4 py-5", className)}>
      {icon ? (
        <span className="mt-0.5 text-ink-3 [&_svg]:size-4" aria-hidden>
          {icon}
        </span>
      ) : null}
      <div className="grid min-w-0 flex-1 basis-56 gap-1">
        <p className="font-medium text-ink">{title}</p>
        {children ? <p className="max-w-[60ch] text-[0.8125rem] text-ink-3">{children}</p> : null}
      </div>
      {action ? <div className="flex items-center gap-2">{action}</div> : null}
    </div>
  );
}

/**
 * Says what failed in words the reader can act on, and offers a retry.
 * `retryHref` is usually the current URL, which re-runs the page's server
 * render for this section.
 */
export function SectionError({ what, retryHref, className }: { what: string; retryHref?: string; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-neg/25 bg-neg-tint px-4 py-3", className)}>
      <p className="text-[0.8125rem] text-ink">
        <span className="font-medium text-neg">Couldn&apos;t load {what}.</span> The rest of the page is unaffected.
      </p>
      {retryHref ? (
        <Link href={retryHref} className="inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-ink-2 hover:text-ink">
          <RotateCw className="size-3.5" aria-hidden /> Retry
        </Link>
      ) : null}
    </div>
  );
}

function Bone({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span className={cn("skeleton block rounded-[4px]", className)} style={style} />;
}

/**
 * The shape of the content that is coming, at its real size. `rows` matches a
 * `DataList`, `chart` a chart of the given height and `metrics` a `MetricGroup`.
 */
export function SectionSkeleton({ kind = "rows", count = 4, height = 220, label = "Loading" }: { kind?: "rows" | "chart" | "metrics"; count?: number; height?: number; label?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      {kind === "rows" ? (
        <div className="divide-y divide-line">
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className="flex h-[var(--row-h)] items-center gap-4 px-3">
              <div className="grid flex-1 gap-1.5">
                <Bone className="h-3 w-[38%]" />
                <Bone className="h-2.5 w-[24%] opacity-70" />
              </div>
              <Bone className="h-3 w-16" />
              <Bone className="hidden h-3 w-16 sm:block" />
              <Bone className="h-5 w-20 rounded-full" />
            </div>
          ))}
        </div>
      ) : kind === "chart" ? (
        <Bone className="w-full rounded-[10px]" style={{ height }} />
      ) : (
        <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className="grid gap-2">
              <Bone className="h-2.5 w-20" />
              <Bone className="h-8 w-28" />
              <Bone className="h-2.5 w-24 opacity-70" />
            </div>
          ))}
        </div>
      )}
      <span className="sr-only">{label}</span>
    </div>
  );
}
