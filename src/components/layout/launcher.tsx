import Link from "@/components/workspace/link";
import type { ShellApp } from "@/lib/apps";
import { AppArt, toneOf } from "@/components/layout/app-art";
import { cn } from "@/lib/utils";

export type AppSignal = { text: string; tone?: "warn" };

/**
 * Every app this person can open, as pictures: the foot of Home. Each tile says
 * what is live in the app right now, or what the app is for when nothing is.
 */
export function Launcher({ apps, signals = {} }: { apps: ShellApp[]; signals?: Partial<Record<string, AppSignal>> }) {
  return (
    <ul role="list" data-tour="launcher" className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
      {apps.map((app) => {
        const tone = toneOf(app.hue);
        const signal = signals[app.key];
        return (
          <li key={app.key} className={tone.className} style={tone.style}>
            <Link
              href={app.href}
              className="group relative flex h-full min-h-[4.75rem] items-stretch overflow-hidden rounded-card bg-surface shadow-card transition-[box-shadow,transform] duration-200 ease-out-quint hover:-translate-y-0.5 hover:shadow-pop motion-reduce:hover:translate-y-0"
            >
              <span className="relative w-28 shrink-0">
                <AppArt app={app.key} className="absolute inset-0 size-full" />
              </span>
              <span className="grid min-w-0 flex-1 content-center gap-0.5 px-4 py-3">
                <span className="flex items-center gap-2 text-sm font-medium text-ink">
                  <span className="truncate">{app.label}</span>
                  {app.count ? (
                    <span className="num inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--app-field-2)] px-1.5 text-[11px] text-[var(--app-ink)]">
                      {app.count}
                      <span className="sr-only"> waiting</span>
                    </span>
                  ) : null}
                </span>
                <span className={cn("line-clamp-2 text-xs leading-snug", signal ? "text-ink-2" : "text-ink-3")}>
                  {signal ? <span className={cn("mr-1.5 inline-block size-1.5 -translate-y-px rounded-full align-middle", signal.tone === "warn" ? "bg-warn" : "bg-[var(--app-accent)]")} aria-hidden /> : null}
                  {signal?.text ?? app.description}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
