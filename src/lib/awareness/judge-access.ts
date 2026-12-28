/**
 * Who is judging, and what they may read. Judges with a link have no account, so
 * these reads use the service role. Everything here therefore starts from a checked
 * judge and hands back only accepted reports of that one Awareness Month, never the
 * judge's own committee's, and never the committee's internal comments.
 */
import { createHash } from "node:crypto";
import { cache } from "react";
import { composeReport, type ReportModel } from "@/lib/awareness/compose";
import { loadReportContext, toReportInput, type CycleRow } from "@/lib/awareness/load";
import type { Criterion } from "@/lib/awareness/judging";
import { hashLink, isLinkKey } from "@/lib/awareness/judge-link";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export interface JudgeSession {
  /** What stands in the address: the link's secret, or the judge's id for an officer who is signed in. */
  key: string;
  judge: { id: string; name: string; profile_id: string | null; committee_id: string | null };
  /** Committees whose reports this judge skips. */
  skips: string[];
  skipName: string | null;
  judging: { id: string; cycle_id: string; status: "setup" | "open" | "review" | "published"; criteria: Criterion[]; closes_at: string | null };
  cycle: CycleRow;
  open: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The judge behind an address, or null. Read once per request. */
export const resolveJudge = cache(async (key: string): Promise<JudgeSession | null> => {
  const admin = createAdminClient();
  const columns = "id, name, profile_id, committee_id, judging_id, last_seen_at";
  let query;
  if (isLinkKey(key)) {
    query = admin.from("awareness_judges").select(columns).eq("link_hash", hashLink(key));
  } else if (UUID.test(key)) {
    // An id is not a secret: it only works for the officer it belongs to, signed in.
    const { data } = await (await createClient()).auth.getUser();
    if (!data.user) return null;
    query = admin.from("awareness_judges").select(columns).eq("id", key).eq("profile_id", data.user.id);
  } else return null;

  const { data: judge } = await query.is("removed_at", null).maybeSingle();
  if (!judge) return null;

  const [{ data: judging }, { data: profile }] = await Promise.all([
    admin.from("awareness_judging").select("id, cycle_id, status, criteria, closes_at").eq("id", judge.judging_id).single(),
    judge.profile_id ? admin.from("profiles").select("committee_id, platform_role, membership_status").eq("id", judge.profile_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!judging || (judge.profile_id && !(profile?.platform_role === "officer" && profile.membership_status === "active"))) return null;

  const skips = [...new Set([judge.committee_id, profile?.committee_id].filter((x): x is string => Boolean(x)))];
  const [{ data: cycle }, { data: own }] = await Promise.all([
    admin.from("awareness_cycles").select("*").eq("id", judging.cycle_id).single(),
    skips.length ? admin.from("committees").select("name").in("id", skips) : Promise.resolve({ data: [] as { name: string }[] }),
  ]);
  if (!cycle) return null;

  // Once in ten minutes is enough to tell officers whether a link has been opened.
  if (!judge.last_seen_at || Date.now() - new Date(judge.last_seen_at).getTime() > 600_000) {
    await admin.from("awareness_judges").update({ last_seen_at: new Date().toISOString() }).eq("id", judge.id);
  }
  return {
    key,
    judge: { id: judge.id, name: judge.name, profile_id: judge.profile_id, committee_id: judge.committee_id },
    skips,
    skipName: (own ?? []).map((c) => c.name).join(" and ") || null,
    judging: judging as JudgeSession["judging"],
    cycle: cycle as CycleRow,
    open: judging.status === "open" && Boolean(judging.closes_at) && new Date(judging.closes_at!).getTime() > Date.now(),
  };
});

export interface JudgeReport {
  id: string;
  committeeId: string;
  committee: string;
  scores: Record<string, number>;
  comment: string | null;
  complete: boolean;
}

/** The reports this judge scores, in an order of their own so no committee is always read last. */
export async function reportsFor(s: JudgeSession): Promise<JudgeReport[]> {
  if (!s.open) return [];
  const admin = createAdminClient();
  const [reports, sheets] = await Promise.all([
    admin.from("awareness_reports").select("id, committee_id, committees(name)").eq("cycle_id", s.cycle.id).eq("status", "accepted"),
    admin.from("awareness_scores").select("report_id, scores, comment, complete").eq("judge_id", s.judge.id),
  ]);
  if (reports.error || sheets.error) throw new Error("The reports could not be read.");
  const mine = new Map(sheets.data.map((x) => [x.report_id as string, x]));
  const order = (id: string) => createHash("md5").update(s.judge.id + id).digest("hex");
  return reports.data
    .filter((r) => !s.skips.includes(r.committee_id))
    .map((r) => {
      const sheet = mine.get(r.id);
      return {
        id: r.id as string,
        committeeId: r.committee_id as string,
        committee: (r.committees as unknown as { name: string }).name,
        scores: (sheet?.scores ?? {}) as Record<string, number>,
        comment: (sheet?.comment ?? null) as string | null,
        complete: Boolean(sheet?.complete),
      };
    })
    .sort((a, b) => order(a.id).localeCompare(order(b.id)));
}

/** The report as it reads, and how many members the committee has: reach is judged for its size. */
export async function readForJudge(s: JudgeSession, report: JudgeReport): Promise<{ model: ReportModel; members: number } | null> {
  const admin = createAdminClient();
  const [ctx, { count }] = await Promise.all([
    loadReportContext(admin, s.cycle, report.committeeId),
    admin.from("profiles").select("id", { count: "exact", head: true }).eq("committee_id", report.committeeId).eq("membership_status", "active"),
  ]);
  return ctx?.report ? { model: composeReport(toReportInput(ctx)), members: count ?? 0 } : null;
}

/** A photo, only if it is shown in a report this judge scores. */
export async function photoForJudge(s: JudgeSession, documentId: string) {
  if (!s.open || !UUID.test(documentId)) return null;
  const admin = createAdminClient();
  const { data: doc } = await admin
    .from("documents")
    .select("id, mime, storage_bucket, storage_ref, entity_id, shows_people, consent_confirmed")
    .eq("id", documentId)
    .eq("entity_type", "awareness_entry")
    .is("deleted_at", null)
    .maybeSingle();
  if (!doc?.mime.startsWith("image/") || (s.cycle.photo_consent_required && doc.shows_people && !doc.consent_confirmed)) return null;
  const { data: entry } = await admin.from("awareness_entries").select("committee_id").eq("id", doc.entity_id).eq("cycle_id", s.cycle.id).in("status", ["ready", "included"]).maybeSingle();
  if (!entry || s.skips.includes(entry.committee_id)) return null;
  const { data: report } = await admin.from("awareness_reports").select("id").eq("cycle_id", s.cycle.id).eq("committee_id", entry.committee_id).eq("status", "accepted").maybeSingle();
  return report ? doc : null;
}
