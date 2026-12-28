import { percent } from "@/lib/announcements";

/** How much of a group has seen or answered: the figure always in words beside the bar. */
export function ReachBar({ part, whole, label }: { part: number; whole: number; label: string }) {
  const p = percent(part, whole);
  return (
    <span className="grid w-full min-w-24 gap-1">
      <span className="num flex items-baseline justify-between gap-2 text-[0.8125rem]"><span className="text-ink">{p}%</span><span className="text-xs text-ink-3">{part} of {whole}</span></span>
      <span className="h-1.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${label}: ${part} of ${whole}`}><span className="block h-full rounded-full bg-brand" style={{ width: `${p}%` }} /></span>
    </span>
  );
}
