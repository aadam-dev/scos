import { optionsText, type PlacePrize } from "@/lib/awareness/prizes";
import { plural } from "@/lib/dates";

/** What each place wins, in words. */
export function PrizeTable({ prizes, upTo }: { prizes: PlacePrize[]; upTo: number }) {
  const shown = prizes.filter((p) => p.place <= upTo).sort((a, b) => a.place - b.place);
  if (!shown.length) return <p className="text-sm text-ink-2">No prizes are set.</p>;
  return (
    <ul className="divide-y divide-line">
      {shown.map((p) => (
        <li key={p.place} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 py-3 first:pt-0">
          <span className="num text-[1.375rem] leading-none font-light text-ink">{p.place}</span>
          <span className="grid gap-1 text-[0.875rem]">
            {p.chair.length ? <span><span className="text-ink-3">Chair: </span>{optionsText(p.chair)}</span> : null}
            {p.members.count ? <span><span className="text-ink-3">{plural(p.members.count, "active member")}: </span>{optionsText(p.members.options)}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
