/** What must be true before a committee can send its Awareness report for sign-off. */
import type { ReportModel } from "./compose";

export interface CheckItem {
  key: string;
  label: string;
  ok: boolean;
  /** Blocking items stop submission; the rest are advice. */
  blocking: boolean;
  detail?: string;
}

export function reportChecklist(model: ReportModel, openComments: number): { items: CheckItem[]; ready: boolean } {
  const items: CheckItem[] = [];

  for (const s of model.sections) {
    if (!s.required) continue;
    const isEvidence = ["team", "individual", "promo"].includes(s.source);
    const ok = isEvidence ? s.entries.length > 0 : s.hasText;
    items.push({
      key: `section:${s.key}`,
      label: isEvidence ? `${s.title} has at least one entry` : `${s.title} is written`,
      ok,
      blocking: true,
    });
  }

  items.push({
    key: "captions",
    label: "Every photo has a caption",
    ok: model.counts.uncaptioned === 0,
    blocking: true,
    detail: model.counts.uncaptioned ? `${model.counts.uncaptioned} photo${model.counts.uncaptioned === 1 ? "" : "s"} still need a caption.` : undefined,
  });

  items.push({
    key: "comments",
    label: "All comments are resolved",
    ok: openComments === 0,
    blocking: true,
    detail: openComments ? `${openComments} open comment${openComments === 1 ? "" : "s"}.` : undefined,
  });

  items.push({
    key: "consent",
    label: "Photos of people have consent confirmed",
    ok: model.counts.withheldImages === 0,
    blocking: false,
    detail: model.counts.withheldImages
      ? `${model.counts.withheldImages} photo${model.counts.withheldImages === 1 ? " is" : "s are"} left out of the report until consent is confirmed.`
      : undefined,
  });

  items.push({
    key: "drafts",
    label: "No evidence left in draft",
    ok: model.counts.drafts === 0,
    blocking: false,
    detail: model.counts.drafts
      ? `${model.counts.drafts} entr${model.counts.drafts === 1 ? "y is" : "ies are"} still drafts and won't appear until marked ready.`
      : undefined,
  });

  return { items, ready: items.every((i) => i.ok || !i.blocking) };
}
