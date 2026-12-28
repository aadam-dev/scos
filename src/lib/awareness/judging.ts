import { z } from "zod";

/**
 * Judging the Awareness Month reports: the starting criteria and the small sums the
 * screens share. The ranking itself is worked out in the database (judging_standings),
 * so what officers see and what is published can never differ.
 */
export interface Criterion {
  key: string;
  title: string;
  about: string;
  /** Counts once, twice or three times. */
  weight: number;
  /** What a 0, 1, 2, 3, 4 and 5 mean, so a 3 is the same for every judge. */
  levels: string[];
}

export const TOP_SCORE = 5;
/** With fewer judges than this, one generous or strict judge decides the result. */
export const ENOUGH_JUDGES = 3;

export const DEFAULT_CRITERIA: Criterion[] = [
  {
    key: "activities",
    title: "Activities",
    about: "How varied and well planned the activities were, and how well they fit the theme.",
    weight: 2,
    levels: [
      "No activity is described.",
      "One small activity, with little planning or link to the theme.",
      "A few activities, but alike or loosely linked to the theme.",
      "Several activities that fit the theme and were planned.",
      "Varied, well planned activities that clearly serve the theme.",
      "Varied and original activities, very well planned and true to the theme throughout.",
    ],
  },
  {
    key: "reach",
    title: "Reach and impact",
    about: "How many people were reached for a committee of this size, and what changed for them.",
    weight: 1,
    levels: [
      "Nothing shows who was reached.",
      "Very few people reached, with no sign of a difference.",
      "Some people reached, but the difference made is unclear.",
      "Fair reach for the committee's size, with some difference shown.",
      "Good reach for its size, with a clear difference shown.",
      "Strong reach for its size, with a clear and lasting difference for people.",
    ],
  },
  {
    key: "teamwork",
    title: "Teamwork",
    about: "How many members took part, and how the work was shared.",
    weight: 1,
    levels: [
      "Nothing shows who took part.",
      "One or two people did everything.",
      "A small group did most of the work.",
      "About half the members took part.",
      "Most members took part, with the work shared.",
      "Nearly everyone took part, and the work was shared well.",
    ],
  },
  {
    key: "evidence",
    title: "Evidence",
    about: "How well photos, dates and figures back up what the report says.",
    weight: 1,
    levels: [
      "No evidence.",
      "Very little evidence, or it doesn't match the report.",
      "Some activities have evidence, but with gaps.",
      "Most activities have evidence.",
      "Nearly every activity has clear evidence with captions.",
      "Every activity is backed by clear photos or records, with captions.",
    ],
  },
  {
    key: "report",
    title: "Report and lessons",
    about: "How clear and honest the report is, and how useful its lessons are to others.",
    weight: 1,
    levels: [
      "The written parts are missing.",
      "Hard to follow, with no lessons.",
      "Readable, but thin or missing lessons.",
      "Clear, with some lessons.",
      "Clear and honest, with useful lessons.",
      "Very clear and honest, with lessons other committees can use.",
    ],
  },
];

export const criteriaSchema = z
  .array(
    z.object({
      key: z.string().regex(/^[a-z0-9_]{2,40}$/),
      title: z.string().trim().min(2, "Give every criterion a name.").max(60, "Keep each name under 60 letters."),
      about: z.string().trim().max(300, "Keep each explanation under 300 letters."),
      weight: z.number().int().min(1).max(3),
      levels: z.array(z.string().trim().min(1, "Describe every score from 0 to 5.").max(200, "Keep each description under 200 letters.")).length(6),
    }),
  )
  .min(2, "Keep at least two criteria.")
  .max(8, "Use eight criteria at most.")
  .refine((c) => new Set(c.map((x) => x.key)).size === c.length, "Two criteria are the same.");

export const maxTotal = (criteria: Pick<Criterion, "weight">[]) => criteria.reduce((n, c) => n + c.weight * TOP_SCORE, 0);

/** One judge's total so far. */
export const sheetTotal = (criteria: Pick<Criterion, "key" | "weight">[], scores: Record<string, number>) => criteria.reduce((n, c) => n + (scores[c.key] ?? 0) * c.weight, 0);

/** At most one decimal: "24.3", "24". */
export const mark = (n: number | string) => Number(n).toLocaleString("en-GB", { maximumFractionDigits: 1 });

/** Judges far enough apart to talk about: a quarter of all the marks or more. */
export const farApart = (spread: number | null, criteria: Pick<Criterion, "weight">[]) => spread !== null && Number(spread) >= maxTotal(criteria) / 4;

export const countsText = (weight: number) => (weight === 1 ? null : weight === 2 ? "Counts twice" : "Counts three times");

export interface Standing {
  report_id: string;
  committee_id: string;
  committee_name: string;
  judges: number;
  total: number | null;
  averages: Record<string, number>;
  spread: number | null;
  place: number | null;
  level: number | null;
  level_size: number;
  undecided: boolean;
}

/**
 * Ideas for honourable mentions: what each report outside the top does better than
 * every other report outside it. Only a clear best, and only a good one (4 or more).
 */
export function mentionIdeas(standings: Standing[], winners: number, criteria: Pick<Criterion, "key" | "title">[]): Map<string, string[]> {
  const rest = standings.filter((s) => s.place !== null && s.place > winners);
  const out = new Map<string, string[]>();
  for (const c of criteria) {
    const best = Math.max(...rest.map((s) => Number(s.averages[c.key] ?? 0)));
    const holders = rest.filter((s) => Number(s.averages[c.key] ?? 0) === best);
    if (best >= 4 && holders.length === 1) out.set(holders[0]!.report_id, [...(out.get(holders[0]!.report_id) ?? []), c.title]);
  }
  return out;
}

export interface PublishedResults {
  cycle_id: string;
  title: string;
  published_at: string;
  winners: number;
  published: { id: string; title: string }[];
  criteria: Pick<Criterion, "key" | "title" | "weight">[];
  top: { place: number; committee: string; mine: boolean }[];
  honourable: { committee: string; citation: string; mine: boolean }[];
  mine: { award: "top" | "honourable" | null; place: number | null; citation: string | null; total: number; judges: number; averages: Record<string, number>; comments: string[] } | null;
}
