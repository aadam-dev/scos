/**
 * Server-side reads for the Awareness builder. Every query runs as the signed-in
 * person, so RLS decides what each role sees (members their committee, officers
 * only what has been submitted to them).
 */
import { CURRENCY } from "@/lib/money";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EntryInput, ImageInput, ReportInput, SectionInput } from "./compose";
import { cycleTemplate, type EntryKind, type SectionSource } from "./template";

export interface CycleRow {
  id: string;
  title: string;
  starts_on: string;
  ends_on: string;
  deadline: string | null;
  template: unknown;
  theme: string | null;
  allow_individual: boolean;
  photo_consent_required: boolean;
  created_at: string;
}

export interface ReportRow {
  id: string;
  cycle_id: string;
  committee_id: string;
  status: "draft" | "submitted" | "returned" | "accepted";
  internal_status: "compiling" | "chair_review" | "ready";
  prepared_by: string | null;
  chair_approved_by: string | null;
  chair_approved_at: string | null;
  chair_review_note: string | null;
  deadline_override: string | null;
  officer_notes: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  version: number;
  pdf_document_id: string | null;
  funds: { collected?: number; spent?: number; currency?: string } | null;
  activities: unknown;
  lessons: string | null;
  updated_at: string;
}

export interface SectionRow {
  id: string;
  report_id: string;
  key: string;
  title: string;
  position: number;
  source: SectionSource;
  required: boolean;
  hint: string | null;
  body: unknown;
  complete: boolean;
  locked_by: string | null;
  locked_at: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface EntryRow {
  id: string;
  cycle_id: string;
  committee_id: string;
  author_id: string;
  kind: EntryKind;
  title: string;
  happened_on: string | null;
  description: string;
  place: string | null;
  platform: string | null;
  reach_estimate: number | null;
  linked_activity_id: string | null;
  status: EntryInput["status"];
  exclude_reason: string | null;
  sort: number;
  created_at: string;
  updated_at: string;
}

export interface DocRow {
  id: string;
  entity_id: string;
  owner_id: string | null;
  caption: string | null;
  mime: string;
  width: number | null;
  height: number | null;
  shows_people: boolean;
  consent_confirmed: boolean;
  sort: number;
  sha256: string | null;
  name: string;
}

export interface CommentRow {
  id: string;
  report_id: string;
  section_key: string | null;
  entry_id: string | null;
  parent_id: string | null;
  author_id: string;
  body: string;
  mentions: string[];
  from_officer: boolean;
  resolved_at: string | null;
  created_at: string;
}

export interface Person {
  id: string;
  full_name: string;
  role: string;
  position: string | null;
  avatar_url: string | null;
}

export interface ReportContext {
  cycle: CycleRow;
  committee: { id: string; name: string; logo_url: string | null };
  report: ReportRow | null;
  sections: SectionRow[];
  entries: EntryRow[];
  tags: { entry_id: string; profile_id: string; confirmed: boolean | null }[];
  images: DocRow[];
  comments: CommentRow[];
  people: Map<string, Person>;
  members: Person[];
}

/** The cycle members are working on: the latest one opened. */
export async function currentCycle(supabase: SupabaseClient): Promise<CycleRow | null> {
  const { data } = await supabase.from("awareness_cycles").select("*").order("created_at", { ascending: false }).limit(1).maybeSingle();
  return (data as CycleRow | null) ?? null;
}

export async function loadReportContext(
  supabase: SupabaseClient,
  cycle: CycleRow,
  committeeId: string,
): Promise<ReportContext | null> {
  const [{ data: committee }, { data: report }, { data: entries }, { data: members }] = await Promise.all([
    supabase.from("committees").select("id, name, logo_url").eq("id", committeeId).maybeSingle(),
    supabase.from("awareness_reports").select("*").eq("cycle_id", cycle.id).eq("committee_id", committeeId).maybeSingle(),
    supabase
      .from("awareness_entries")
      .select("*")
      .eq("cycle_id", cycle.id)
      .eq("committee_id", committeeId)
      .order("sort")
      .order("created_at"),
    // Members can't read teammates' profiles directly; the directory returns names only.
    supabase.rpc("committee_directory", { p_committee: committeeId }),
  ]);
  if (!committee) return null;

  const entryRows = (entries ?? []) as EntryRow[];
  const entryIds = entryRows.map((e) => e.id);
  const reportRow = (report as ReportRow | null) ?? null;

  const [{ data: tags }, { data: images }, { data: sections }, { data: comments }] = await Promise.all([
    entryIds.length
      ? supabase.from("awareness_entry_members").select("entry_id, profile_id, confirmed").in("entry_id", entryIds)
      : Promise.resolve({ data: [] }),
    entryIds.length
      ? supabase
          .from("documents")
          .select("id, entity_id, owner_id, caption, mime, width, height, shows_people, consent_confirmed, sort, sha256, name")
          .eq("entity_type", "awareness_entry")
          .in("entity_id", entryIds)
          .is("deleted_at", null)
          .order("sort")
          .order("created_at")
      : Promise.resolve({ data: [] }),
    reportRow
      ? supabase.from("awareness_report_sections").select("*").eq("report_id", reportRow.id).order("position")
      : Promise.resolve({ data: [] }),
    reportRow
      ? supabase.from("awareness_comments").select("*").eq("report_id", reportRow.id).order("created_at")
      : Promise.resolve({ data: [] }),
  ]);

  const memberRows = (members ?? []) as Person[];
  const people = new Map(memberRows.map((m) => [m.id, m]));

  // Authors or commenters outside the member list (an officer, a member who left).
  const commentRows = (comments ?? []) as CommentRow[];
  const missing = new Set<string>();
  for (const e of entryRows) if (!people.has(e.author_id)) missing.add(e.author_id);
  for (const c of commentRows) if (!people.has(c.author_id)) missing.add(c.author_id);
  for (const t of (tags ?? []) as ReportContext["tags"]) if (!people.has(t.profile_id)) missing.add(t.profile_id);
  if (missing.size) {
    // Officers read every profile; members only see their own, so others stay unnamed.
    const { data: extra } = await supabase.from("profiles").select("id, full_name, role, position, avatar_url").in("id", [...missing]);
    for (const p of (extra ?? []) as Person[]) people.set(p.id, p);
  }

  return {
    cycle,
    committee: committee as ReportContext["committee"],
    report: reportRow,
    sections: (sections ?? []) as SectionRow[],
    entries: entryRows,
    tags: (tags ?? []) as ReportContext["tags"],
    images: (images ?? []) as DocRow[],
    comments: commentRows,
    people,
    members: memberRows,
  };
}

export function personName(ctx: Pick<ReportContext, "people">, id: string | null | undefined): string {
  if (!id) return "Someone";
  return ctx.people.get(id)?.full_name ?? "Former member";
}

export function toEntryInput(ctx: ReportContext, e: EntryRow): EntryInput {
  return {
    id: e.id,
    kind: e.kind,
    title: e.title,
    happenedOn: e.happened_on,
    description: e.description,
    place: e.place,
    platform: e.platform,
    reachEstimate: e.reach_estimate,
    status: e.status,
    excludeReason: e.exclude_reason,
    sort: e.sort,
    author: { id: e.author_id, name: personName(ctx, e.author_id) },
    tags: ctx.tags
      .filter((t) => t.entry_id === e.id)
      .map((t) => ({ id: t.profile_id, name: personName(ctx, t.profile_id), confirmed: t.confirmed })),
    images: ctx.images.filter((d) => d.entity_id === e.id).map(toImageInput),
  };
}

export function toImageInput(d: DocRow): ImageInput {
  return {
    id: d.id,
    caption: d.caption,
    mime: d.mime,
    width: d.width,
    height: d.height,
    showsPeople: d.shows_people,
    consentConfirmed: d.consent_confirmed,
  };
}

/** Sections as stored, or the cycle template when the report hasn't been started. */
export function sectionInputs(ctx: ReportContext): SectionInput[] {
  if (ctx.sections.length) {
    return ctx.sections.map((s) => ({
      key: s.key,
      title: s.title,
      source: s.source,
      required: s.required,
      hint: s.hint,
      body: s.body,
      position: s.position,
    }));
  }
  return cycleTemplate(ctx.cycle.template).map((t, i) => ({ ...t, body: {}, position: i }));
}

export function toReportInput(ctx: ReportContext): ReportInput {
  const funds = ctx.report?.funds ?? {};
  return {
    committeeName: ctx.committee.name,
    cycleTitle: ctx.cycle.title,
    theme: ctx.cycle.theme,
    consentRequired: ctx.cycle.photo_consent_required,
    funds: {
      collected: Number(funds.collected ?? 0) || 0,
      spent: Number(funds.spent ?? 0) || 0,
      currency: (funds.currency ?? CURRENCY).toUpperCase(),
    },
    entries: ctx.entries.map((e) => toEntryInput(ctx, e)),
    sections: sectionInputs(ctx),
  };
}

export function openCommentCount(ctx: Pick<ReportContext, "comments">): number {
  return ctx.comments.filter((c) => !c.resolved_at && !c.parent_id).length;
}

/** Who may sign the report off: chair or vice chair, and not the person who prepared it. */
export function canSignOff(viewer: { id: string; role: string; position?: string | null }, report: ReportRow | null): boolean {
  const chairLevel = viewer.role === "chair" || viewer.position === "vice_chair";
  return chairLevel && Boolean(report) && report!.prepared_by !== viewer.id;
}

/** The person who sends a report can't sign it, so someone else has to be able to. */
export function someoneElseSigns(sender: string, people: Map<string, { id: string; role?: string | null; position?: string | null }>): boolean {
  return [...people.values()].some((p) => p.id !== sender && (p.role === "chair" || p.position === "vice_chair"));
}
export const NOBODY_TO_SIGN = "Whoever sends the report can't also sign it off. Ask your secretary to send it, then you sign.";

export function isCurator(viewer: { role: string; position?: string | null }): boolean {
  return viewer.role === "chair" || viewer.role === "secretary" || viewer.position === "vice_chair";
}
