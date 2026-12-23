/**
 * The default Awareness Month report structure. Officers can change it per cycle
 * (awareness_cycles.template); this is used when a cycle has no template of its own.
 * Decision H-07 in docs/audit/human-decisions.md.
 */

export type SectionSource =
  | "narrative" // written by the committee
  | "figures" // key numbers, computed from evidence
  | "team" // team activities, one subsection each
  | "individual" // individual outreach, grouped by member
  | "promo" // promotion and media
  | "funds" // money raised and spent
  | "credits" // contributors appendix
  | "cover";

export interface TemplateSection {
  key: string;
  title: string;
  source: SectionSource;
  required: boolean;
  hint: string;
}

export const DEFAULT_TEMPLATE: TemplateSection[] = [
  { key: "summary", title: "Executive summary", source: "narrative", required: true, hint: "Three or four sentences: what the committee did this Awareness Month, who it reached and what changed." },
  { key: "committee", title: "Committee and team", source: "narrative", required: false, hint: "Who led the campaign, how the work was shared, and any partners." },
  { key: "figures", title: "Key figures", source: "figures", required: false, hint: "These numbers are counted from the evidence members added. Add a sentence of context if it helps." },
  { key: "team", title: "Team activities", source: "team", required: true, hint: "Each team activity appears here with its photos and captions. Add a short introduction." },
  { key: "individual", title: "Individual outreach", source: "individual", required: false, hint: "What members did on their own, grouped by member." },
  { key: "promo", title: "Promotion and media", source: "promo", required: false, hint: "Posts, flyers, broadcasts and their reach." },
  { key: "funds", title: "Funds", source: "funds", required: false, hint: "Money raised and spent for the campaign, with a short note on how it was used." },
  { key: "lessons", title: "Challenges and lessons", source: "narrative", required: true, hint: "What was hard, what you would do differently, and what worked well." },
  { key: "recommendations", title: "Recommendations", source: "narrative", required: false, hint: "What the SC officers or next year's committee should do." },
  { key: "credits", title: "Contributors", source: "credits", required: false, hint: "Everyone who added evidence or was tagged in it." },
];

const SOURCES = new Set<SectionSource>(["narrative", "figures", "team", "individual", "promo", "funds", "credits", "cover"]);

/** Read a cycle's template, falling back to the default when it's missing or malformed. */
export function cycleTemplate(raw: unknown): TemplateSection[] {
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as { sections?: unknown })?.sections) ? (raw as { sections: unknown[] }).sections : null;
  if (!list || list.length === 0) return DEFAULT_TEMPLATE;
  const parsed: TemplateSection[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const s = item as Partial<TemplateSection>;
    if (!s || typeof s.key !== "string" || !/^[a-z0-9_]{2,40}$/.test(s.key) || seen.has(s.key)) continue;
    if (typeof s.title !== "string" || !s.title.trim()) continue;
    const source = SOURCES.has(s.source as SectionSource) ? (s.source as SectionSource) : "narrative";
    seen.add(s.key);
    parsed.push({ key: s.key, title: s.title.trim(), source, required: Boolean(s.required), hint: typeof s.hint === "string" ? s.hint : "" });
  }
  return parsed.length ? parsed : DEFAULT_TEMPLATE;
}

export const ENTRY_KINDS = {
  team_activity: { label: "Team activity", section: "team", hint: "Something the committee did together: a school visit, a masjid talk, a stall." },
  individual_outreach: { label: "Individual outreach", section: "individual", hint: "Something you did yourself: a talk to your class, a conversation at work, a family gathering." },
  promo_post: { label: "Promotion or media", section: "promo", hint: "A post, flyer, broadcast or reel. Add a screenshot showing the post and its reach." },
  other: { label: "Other", section: "team", hint: "Anything else worth recording for Awareness Month." },
} as const;

export type EntryKind = keyof typeof ENTRY_KINDS;

export const PLACE_SUGGESTIONS = ["School", "Masjid", "University", "Community centre", "Market", "Online"];
export const PLATFORM_SUGGESTIONS = ["WhatsApp", "Instagram", "Facebook", "TikTok", "X", "YouTube", "Radio", "TV", "Flyer"];
