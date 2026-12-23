/**
 * Builds the Awareness report from the committee's evidence and written sections.
 * Pure: the reader view, the PDF, the checklist and the tests all use this one model,
 * so what the officer reads is exactly what the committee saw before submitting.
 */
import type { EntryKind, SectionSource } from "./template";
import { wordCount } from "./richtext";

export interface ImageInput {
  id: string;
  caption: string | null;
  mime: string;
  width: number | null;
  height: number | null;
  showsPeople: boolean;
  consentConfirmed: boolean;
}

export interface PersonRef {
  id: string;
  name: string;
}

export interface EntryInput {
  id: string;
  kind: EntryKind;
  title: string;
  happenedOn: string | null;
  description: string;
  place: string | null;
  platform: string | null;
  reachEstimate: number | null;
  status: "draft" | "ready" | "included" | "excluded";
  excludeReason: string | null;
  sort: number;
  author: PersonRef;
  tags: (PersonRef & { confirmed: boolean | null })[];
  images: ImageInput[];
}

export interface SectionInput {
  key: string;
  title: string;
  source: SectionSource;
  required: boolean;
  hint: string | null;
  body: unknown;
  position: number;
}

export interface ReportInput {
  committeeName: string;
  cycleTitle: string;
  theme: string | null;
  consentRequired: boolean;
  funds: { collected: number; spent: number; currency: string };
  entries: EntryInput[];
  sections: SectionInput[];
}

export interface ComposedEntry extends Omit<EntryInput, "images"> {
  anchor: string;
  images: ImageInput[];
  withheldImages: number;
  people: PersonRef[];
}

export interface Figures {
  teamActivities: number;
  individualOutreach: number;
  promoPosts: number;
  estimatedReach: number;
  membersInvolved: number;
  images: number;
  places: { label: string; count: number }[];
  fundsCollected: number;
  fundsSpent: number;
  currency: string;
}

export interface Credit extends PersonRef {
  authored: number;
  tagged: number;
}

export interface ComposedSection {
  key: string;
  number: number;
  anchor: string;
  title: string;
  source: SectionSource;
  required: boolean;
  hint: string | null;
  body: unknown;
  hasText: boolean;
  entries: ComposedEntry[];
  groups: { member: PersonRef; entries: ComposedEntry[] }[];
}

export interface TocItem {
  number: number;
  anchor: string;
  title: string;
  children: { anchor: string; title: string }[];
}

export interface ReportModel {
  title: string;
  committeeName: string;
  cycleTitle: string;
  theme: string | null;
  toc: TocItem[];
  sections: ComposedSection[];
  figures: Figures;
  credits: Credit[];
  counts: { drafts: number; excluded: number; withheldImages: number; uncaptioned: number };
}

const KIND_SECTION: Record<EntryKind, SectionSource> = {
  team_activity: "team",
  individual_outreach: "individual",
  promo_post: "promo",
  other: "team",
};

export const inReport = (e: Pick<EntryInput, "status">) => e.status === "ready" || e.status === "included";

function byOrder(a: EntryInput, b: EntryInput) {
  return a.sort - b.sort || (a.happenedOn ?? "").localeCompare(b.happenedOn ?? "") || a.title.localeCompare(b.title);
}

/** People credited on an entry: its author plus tags not declined. */
export function entryPeople(e: EntryInput): PersonRef[] {
  const out = new Map<string, PersonRef>([[e.author.id, e.author]]);
  for (const t of e.tags) if (t.confirmed !== false) out.set(t.id, { id: t.id, name: t.name });
  return [...out.values()];
}

export function composeReport(input: ReportInput): ReportModel {
  const included = input.entries.filter(inReport).sort(byOrder);

  let withheldTotal = 0;
  let uncaptioned = 0;
  const composed = included.map((e): ComposedEntry => {
    const shown = e.images.filter((img) => !(input.consentRequired && img.showsPeople && !img.consentConfirmed));
    const withheld = e.images.length - shown.length;
    withheldTotal += withheld;
    uncaptioned += shown.filter((img) => !img.caption?.trim()).length;
    return { ...e, anchor: `entry-${e.id.slice(0, 8)}`, images: shown, withheldImages: withheld, people: entryPeople(e) };
  });

  const bySource = (source: SectionSource) => composed.filter((e) => KIND_SECTION[e.kind] === source);

  const people = new Map<string, Credit>();
  const credit = (p: PersonRef, field: "authored" | "tagged") => {
    const c = people.get(p.id) ?? { ...p, authored: 0, tagged: 0 };
    c[field] += 1;
    people.set(p.id, c);
  };
  for (const e of composed) {
    credit(e.author, "authored");
    for (const t of e.tags) if (t.confirmed !== false && t.id !== e.author.id) credit(t, "tagged");
  }
  const credits = [...people.values()].sort((a, b) => b.authored + b.tagged - (a.authored + a.tagged) || a.name.localeCompare(b.name));

  const places = new Map<string, number>();
  for (const e of composed) {
    const label = (e.place ?? "").trim();
    if (label) places.set(label, (places.get(label) ?? 0) + 1);
  }

  const figures: Figures = {
    teamActivities: composed.filter((e) => KIND_SECTION[e.kind] === "team").length,
    individualOutreach: bySource("individual").length,
    promoPosts: bySource("promo").length,
    estimatedReach: composed.reduce((sum, e) => sum + (e.reachEstimate ?? 0), 0),
    membersInvolved: credits.length,
    images: composed.reduce((sum, e) => sum + e.images.length, 0),
    places: [...places.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    fundsCollected: input.funds.collected,
    fundsSpent: input.funds.spent,
    currency: input.funds.currency,
  };

  const ordered = [...input.sections].sort((a, b) => a.position - b.position);
  const sections: ComposedSection[] = ordered.map((s, i) => {
    const entries = ["team", "individual", "promo"].includes(s.source) ? bySource(s.source) : [];
    const groups: ComposedSection["groups"] = [];
    if (s.source === "individual") {
      const map = new Map<string, { member: PersonRef; entries: ComposedEntry[] }>();
      for (const e of entries) {
        const g = map.get(e.author.id) ?? { member: e.author, entries: [] };
        g.entries.push(e);
        map.set(e.author.id, g);
      }
      groups.push(...[...map.values()].sort((a, b) => a.member.name.localeCompare(b.member.name)));
    }
    return {
      key: s.key,
      number: i + 1,
      anchor: `section-${s.key}`,
      title: s.title,
      source: s.source,
      required: s.required,
      hint: s.hint,
      body: s.body,
      hasText: wordCount(s.body) > 0,
      entries,
      groups,
    };
  });

  const toc: TocItem[] = sections.map((s) => ({
    number: s.number,
    anchor: s.anchor,
    title: s.title,
    children:
      s.source === "individual"
        ? s.groups.map((g) => ({ anchor: `${s.anchor}-${g.member.id.slice(0, 8)}`, title: g.member.name }))
        : s.entries.map((e) => ({ anchor: e.anchor, title: e.title })),
  }));

  return {
    title: `${input.committeeName}: ${input.cycleTitle}`,
    committeeName: input.committeeName,
    cycleTitle: input.cycleTitle,
    theme: input.theme,
    toc,
    sections,
    figures,
    credits,
    counts: {
      drafts: input.entries.filter((e) => e.status === "draft").length,
      excluded: input.entries.filter((e) => e.status === "excluded").length,
      withheldImages: withheldTotal,
      uncaptioned,
    },
  };
}
