import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { ComposedEntry, ComposedSection, ReportModel } from "@/lib/awareness/compose";
import { cn } from "@/lib/utils";
import { RichText } from "./rich-text";

const fmt = (n: number) => n.toLocaleString("en-GB");
const day = (d: string | null) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null;

/**
 * The report as it will be read: contents on the side (on top on a phone), numbered
 * sections, photos with their captions. The same model drives the PDF, so what a
 * committee previews is exactly what the officers receive.
 *
 * `sectionExtras` lets the builder put an editor or comments under a section.
 */
export function ReportReader({
  model,
  sectionExtras,
  entryExtras,
  header,
  contents = "side",
  photoHref = (id) => `/api/documents/${id}`,
}: {
  model: ReportModel;
  sectionExtras?: (section: ComposedSection) => ReactNode;
  entryExtras?: (entry: ComposedEntry) => ReactNode;
  header?: ReactNode;
  /** "top" folds the contents away above the report, where something else needs the side. */
  contents?: "side" | "top";
  /** Where photos are read from. Judges without an account have a route of their own. */
  photoHref?: (id: string) => string;
}) {
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)]", contents === "side" ? "gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start" : "gap-4")}>
      <Contents folded={contents === "top"}>
        <ol className="grid grid-cols-[minmax(0,1fr)] gap-0.5 rounded-card bg-surface p-2 text-[0.8125rem] shadow-card">
          {model.toc.map((t) => (
            <li key={t.anchor} className="min-w-0">
              <a href={`#${t.anchor}`} className="flex gap-2 rounded-[6px] px-2 py-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink">
                <span className="num w-5 shrink-0 text-ink-3">{t.number}</span>
                <span className="min-w-0">{t.title}</span>
              </a>
              {t.children.length ? (
                <ol className="mb-1 ml-9 grid grid-cols-[minmax(0,1fr)] gap-0.5 border-l border-line pl-2">
                  {t.children.slice(0, 15).map((c) => (
                    <li key={c.anchor}>
                      <a href={`#${c.anchor}`} className="block truncate py-0.5 text-ink-3 hover:text-ink">
                        {c.title}
                      </a>
                    </li>
                  ))}
                  {t.children.length > 15 ? <li className="py-0.5 text-ink-3">and {t.children.length - 15} more</li> : null}
                </ol>
              ) : null}
            </li>
          ))}
        </ol>
      </Contents>

      <article className="grid min-w-0 gap-4">
        <header className="rounded-panel bg-panel p-1.5">
          <div className="rounded-card bg-surface px-5 py-6 shadow-card sm:px-8 sm:py-8">
            <p className="text-[0.75rem] font-medium tracking-[0.08em] text-brand uppercase">IOU Student Committee · Awareness Month</p>
            <h2 className="mt-2 text-[1.75rem] leading-tight tracking-[-0.02em] text-ink sm:text-[2rem]">{model.committeeName}</h2>
            <p className="mt-1 text-ink-2">{model.cycleTitle}</p>
            {model.theme ? <p className="mt-1 text-[0.875rem] text-ink-3">Theme: {model.theme}</p> : null}
            {header}
          </div>
        </header>

        {model.sections.map((s) => (
          <section key={s.key} id={s.anchor} className="scroll-mt-20 rounded-panel bg-panel p-1.5" aria-labelledby={`${s.anchor}-h`}>
            <div className="flex flex-wrap items-baseline gap-2.5 px-4 pt-3 pb-2.5">
              <span className="num text-[0.8125rem] text-ink-3">{String(s.number).padStart(2, "0")}</span>
              <h3 id={`${s.anchor}-h`} className="text-[1.0625rem] font-medium tracking-[-0.01em] text-ink">
                {s.title}
              </h3>
              {s.required ? <span className="text-[0.75rem] text-ink-3">Required</span> : null}
            </div>
            <div className="grid gap-4 rounded-card bg-surface p-4 shadow-card sm:p-6">
              {sectionExtras ? sectionExtras(s) : <RichText body={s.body} />}
              <SectionData section={s} model={model} entryExtras={entryExtras} photoHref={photoHref} />
            </div>
          </section>
        ))}
      </article>
    </div>
  );
}

function Contents({ folded, children }: { folded: boolean; children: ReactNode }) {
  if (folded) {
    return (
      <details className="group rounded-panel bg-panel p-1.5">
        <summary className="flex cursor-pointer list-none items-center justify-between rounded-card px-3 py-2 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-[var(--focus)] [&::-webkit-details-marker]:hidden">
          Contents <ChevronDown className="size-4 text-ink-3 transition-transform duration-150 group-open:rotate-180" aria-hidden />
        </summary>
        <nav aria-label="Contents">{children}</nav>
      </details>
    );
  }
  return (
    <nav aria-label="Contents" className="rounded-panel bg-panel p-1.5 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
      <p className="px-3 pt-2 pb-1.5 text-sm font-semibold text-ink">Contents</p>
      {children}
    </nav>
  );
}

type Photo = (id: string) => string;

function SectionData({ section, model, entryExtras, photoHref }: { section: ComposedSection; model: ReportModel; entryExtras?: (e: ComposedEntry) => ReactNode; photoHref: Photo }) {
  const f = model.figures;
  switch (section.source) {
    case "figures":
      return (
        <div className="grid gap-4">
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[
              ["Team activities", f.teamActivities],
              ["Individual outreach", f.individualOutreach],
              ["Promotion and media", f.promoPosts],
              ["People reached (estimate)", f.estimatedReach],
              ["Members involved", f.membersInvolved],
              ["Photos", f.images],
            ].map(([label, value]) => (
              <div key={label} className="rounded-card border border-line px-3 py-2.5">
                <dt className="text-[0.75rem] text-ink-3">{label}</dt>
                <dd className="num text-[1.375rem] text-ink">{fmt(Number(value))}</dd>
              </div>
            ))}
          </dl>
          {f.places.length ? (
            <table className="w-full text-[0.875rem]">
              <caption className="sr-only">Where activities took place</caption>
              <thead>
                <tr className="border-b border-line text-left text-[0.75rem] text-ink-3">
                  <th className="py-1.5 font-medium">Where</th>
                  <th className="py-1.5 text-right font-medium">Activities</th>
                </tr>
              </thead>
              <tbody>
                {f.places.map((p) => (
                  <tr key={p.label} className="border-b border-line last:border-0">
                    <td className="py-1.5">{p.label}</td>
                    <td className="num py-1.5 text-right">{p.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          <p className="text-[0.75rem] text-ink-3">Counted from the evidence in this report.</p>
        </div>
      );
    case "funds": {
      const money = (n: number) => `${f.currency} ${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      return (
        <dl className="grid grid-cols-3 gap-2">
          {[
            ["Raised", f.fundsCollected],
            ["Spent", f.fundsSpent],
            ["Balance", f.fundsCollected - f.fundsSpent],
          ].map(([label, v]) => (
            <div key={label} className="rounded-card border border-line px-3 py-2.5">
              <dt className="text-[0.75rem] text-ink-3">{label}</dt>
              <dd className="num text-[1.0625rem] text-ink">{money(Number(v))}</dd>
            </div>
          ))}
        </dl>
      );
    }
    case "team":
    case "promo":
      return section.entries.length ? (
        <div className="grid gap-4">
          {section.entries.map((e) => (
            <Entry key={e.id} entry={e} extras={entryExtras} photoHref={photoHref} />
          ))}
        </div>
      ) : (
        <p className="text-[0.8125rem] text-ink-3">No evidence in this section yet.</p>
      );
    case "individual":
      return section.groups.length ? (
        <div className="grid gap-5">
          {section.groups.map((g) => (
            <div key={g.member.id} id={`${section.anchor}-${g.member.id.slice(0, 8)}`} className="grid scroll-mt-20 gap-3">
              <h4 className="text-[0.9375rem] font-medium text-ink">{g.member.name}</h4>
              {g.entries.map((e) => (
                <Entry key={e.id} entry={e} extras={entryExtras} photoHref={photoHref} />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[0.8125rem] text-ink-3">No individual outreach recorded.</p>
      );
    case "credits":
      return model.credits.length ? (
        <table className="w-full text-[0.875rem]">
          <thead>
            <tr className="border-b border-line text-left text-[0.75rem] text-ink-3">
              <th className="py-1.5 font-medium">Member</th>
              <th className="py-1.5 text-right font-medium">Added</th>
              <th className="py-1.5 text-right font-medium">Tagged in</th>
            </tr>
          </thead>
          <tbody>
            {model.credits.map((c) => (
              <tr key={c.id} className="border-b border-line last:border-0">
                <td className="py-1.5">{c.name}</td>
                <td className="num py-1.5 text-right">{c.authored}</td>
                <td className="num py-1.5 text-right">{c.tagged}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-[0.8125rem] text-ink-3">Contributors appear here as evidence is added.</p>
      );
    default:
      return null;
  }
}

function Entry({ entry, extras, photoHref }: { entry: ComposedEntry; extras?: (e: ComposedEntry) => ReactNode; photoHref: Photo }) {
  const meta = [day(entry.happenedOn), entry.place, entry.platform, entry.reachEstimate ? `about ${fmt(entry.reachEstimate)} reached` : null].filter(Boolean);
  return (
    <div id={entry.anchor} className="grid scroll-mt-20 gap-2 border-t border-line pt-4 first:border-0 first:pt-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <h4 className="text-[0.9375rem] font-medium text-ink">{entry.title}</h4>
          {meta.length ? <p className="text-[0.8125rem] text-ink-3">{meta.join(" · ")}</p> : null}
        </div>
        {extras ? extras(entry) : null}
      </div>
      {entry.description ? <p className="max-w-[72ch] text-[0.9375rem] text-ink-2">{entry.description}</p> : null}
      <p className="text-[0.8125rem] text-ink-3">With {entry.people.map((p) => p.name).join(", ")}</p>
      {entry.images.length ? (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {entry.images.map((img) => (
            <li key={img.id} className="grid gap-1">
              <a href={photoHref(img.id)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-[8px] bg-surface-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- served from the access-checked documents route */}
                <img src={photoHref(img.id)} alt={img.caption ?? ""} loading="lazy" className="aspect-[4/3] w-full object-cover" />
              </a>
              {img.caption ? <p className="text-[0.75rem] text-ink-3">{img.caption}</p> : <p className="text-[0.75rem] text-warn">No caption yet</p>}
            </li>
          ))}
        </ul>
      ) : null}
      {entry.withheldImages ? (
        <p className="text-[0.75rem] text-ink-3">
          {entry.withheldImages} photo{entry.withheldImages === 1 ? "" : "s"} kept out until consent is confirmed.
        </p>
      ) : null}
    </div>
  );
}
