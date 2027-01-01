"use server";

/**
 * Awareness Month report builder: evidence, tags, photos, sections, comments and
 * the committee's internal sign-off. Officer review lives in ./awareness.ts.
 *
 * Every write runs as the signed-in person; RLS and the guard triggers in
 * 20261222110000_documents_and_awareness_builder.sql are the real rules. The checks
 * here give clear messages and keep the UI honest.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { notify } from "@/lib/notify";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { storeDocument } from "@/lib/documents";
import { canWriteSection, lockHolder } from "@/lib/awareness/locks";
import { composeReport } from "@/lib/awareness/compose";
import { reportChecklist } from "@/lib/awareness/checklist";
import { cycleTemplate, ENTRY_KINDS } from "@/lib/awareness/template";
import { isRichDoc, plainText } from "@/lib/awareness/richtext";
import { canSignOff, currentCycle, isCurator, loadReportContext, NOBODY_TO_SIGN, someoneElseSigns, openCommentCount, toReportInput, type CycleRow, type ReportRow } from "@/lib/awareness/load";
import { finaliseSubmission } from "@/lib/awareness/submit";
import { MOST_USD } from "@/lib/money";
import { guardMessage } from "@/lib/ops";
import { localFrom, moneyFrom, rememberRate, type Local } from "@/lib/rates";
import type { ActionResult } from "@/lib/types";

type Result = ActionResult & { id?: string };

function refresh() {
  revalidatePath("/awareness", "layout");
  revalidatePath("/officer/awareness", "layout");
}

const uuid = z.string().uuid();

async function viewer() {
  const profile = await requireProfile();
  const supabase = await createClient();
  return { profile, supabase };
}

async function cycleById(supabase: Awaited<ReturnType<typeof createClient>>, id: string): Promise<CycleRow | null> {
  const { data } = await supabase.from("awareness_cycles").select("*").eq("id", id).maybeSingle();
  return (data as CycleRow | null) ?? null;
}

/**
 * Make sure the committee has a report for the cycle, with its sections seeded from
 * the cycle template. Any active member may start it.
 */
export async function ensureAwarenessReport(cycleId: string): Promise<{ id: string } | null> {
  const { profile, supabase } = await viewer();
  if (!uuid.safeParse(cycleId).success) return null;
  const { data: existing } = await supabase
    .from("awareness_reports")
    .select("id")
    .eq("cycle_id", cycleId)
    .eq("committee_id", profile.committee_id)
    .maybeSingle();

  let reportId = existing?.id as string | undefined;
  if (!reportId) {
    const { data: created, error } = await supabase
      .from("awareness_reports")
      .insert({ cycle_id: cycleId, committee_id: profile.committee_id, status: "draft" })
      .select("id")
      .single();
    if (error || !created) {
      // Someone else started it at the same moment.
      const { data: again } = await supabase
        .from("awareness_reports")
        .select("id")
        .eq("cycle_id", cycleId)
        .eq("committee_id", profile.committee_id)
        .maybeSingle();
      reportId = again?.id;
    } else {
      reportId = created.id;
    }
  }
  if (!reportId) return null;

  const { count } = await supabase
    .from("awareness_report_sections")
    .select("id", { count: "exact", head: true })
    .eq("report_id", reportId);
  if (!count) {
    const cycle = await cycleById(supabase, cycleId);
    const template = cycleTemplate(cycle?.template);
    await supabase.from("awareness_report_sections").upsert(
      template.map((t, i) => ({
        report_id: reportId,
        key: t.key,
        title: t.title,
        position: i,
        source: t.source,
        required: t.required,
        hint: t.hint,
        body: {},
      })),
      { onConflict: "report_id,key", ignoreDuplicates: true },
    );
  }
  return { id: reportId };
}

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

const entrySchema = z.object({
  id: uuid.optional(),
  cycleId: uuid,
  kind: z.enum(Object.keys(ENTRY_KINDS) as [keyof typeof ENTRY_KINDS, ...(keyof typeof ENTRY_KINDS)[]]),
  title: z.string().trim().min(3, "Give it a title of at least 3 characters.").max(160),
  happenedOn: z.string().trim().optional(),
  description: z.string().trim().max(4000).default(""),
  place: z.string().trim().max(120).optional(),
  platform: z.string().trim().max(80).optional(),
  reachEstimate: z.coerce.number().int().min(0).max(10_000_000).optional(),
  ready: z.boolean(),
  tags: z.array(uuid).max(40),
});

/** Create or update a piece of evidence and its tags. Returns the entry id. */
export async function saveAwarenessEntry(formData: FormData): Promise<Result> {
  const { profile, supabase } = await viewer();
  const parsed = entrySchema.safeParse({
    id: formData.get("id") || undefined,
    cycleId: formData.get("cycleId"),
    kind: formData.get("kind"),
    title: formData.get("title"),
    happenedOn: formData.get("happenedOn") || undefined,
    description: formData.get("description") ?? "",
    place: formData.get("place") || undefined,
    platform: formData.get("platform") || undefined,
    reachEstimate: formData.get("reachEstimate") || undefined,
    ready: formData.get("ready") === "on" || formData.get("ready") === "true",
    tags: formData.getAll("tags").map(String).filter(Boolean),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the evidence details." };
  const v = parsed.data;
  if (v.happenedOn && Number.isNaN(Date.parse(v.happenedOn))) return { ok: false, message: "That date isn't valid." };

  const cycle = await cycleById(supabase, v.cycleId);
  if (!cycle) return { ok: false, message: "That Awareness cycle wasn't found." };
  if (v.kind === "individual_outreach" && !cycle.allow_individual) {
    return { ok: false, message: "This cycle collects team activities only." };
  }

  const row = {
    kind: v.kind,
    title: v.title,
    happened_on: v.happenedOn || null,
    description: v.description,
    place: v.place || null,
    platform: v.platform || null,
    reach_estimate: v.reachEstimate ?? null,
  };

  let entryId = v.id;
  let previousTags: string[] = [];
  if (entryId) {
    const { data: current } = await supabase.from("awareness_entries").select("id, status, author_id").eq("id", entryId).maybeSingle();
    if (!current) return { ok: false, message: "That evidence wasn't found." };
    const status = current.status === "included" || current.status === "excluded" ? current.status : v.ready ? "ready" : "draft";
    const { error } = await supabase.from("awareness_entries").update({ ...row, status }).eq("id", entryId);
    if (error) return { ok: false, message: "Couldn't save. The report may already be with the officers." };
    const { data: tags } = await supabase.from("awareness_entry_members").select("profile_id").eq("entry_id", entryId);
    previousTags = (tags ?? []).map((t) => t.profile_id as string);
  } else {
    const { data: created, error } = await supabase
      .from("awareness_entries")
      .insert({
        ...row,
        cycle_id: v.cycleId,
        committee_id: profile.committee_id,
        author_id: profile.id,
        status: v.ready ? "ready" : "draft",
      })
      .select("id")
      .single();
    if (error || !created) return { ok: false, message: "Couldn't add the evidence. The report may already be with the officers." };
    entryId = created.id as string;
  }

  // Tags: add new, remove dropped. The author is credited anyway, so not tagged.
  const wanted = new Set(v.tags.filter((t) => t !== profile.id));
  const toAdd = [...wanted].filter((t) => !previousTags.includes(t));
  const toRemove = previousTags.filter((t) => !wanted.has(t));
  if (toRemove.length) {
    await supabase.from("awareness_entry_members").delete().eq("entry_id", entryId).in("profile_id", toRemove);
  }
  if (toAdd.length) {
    const { error } = await supabase
      .from("awareness_entry_members")
      .insert(toAdd.map((pid) => ({ entry_id: entryId, profile_id: pid, added_by: profile.id })));
    if (!error) {
      for (const memberId of toAdd) {
        await notify(supabase, {
          kind: "awareness.entry_tagged",
          committeeId: profile.committee_id,
          memberId,
          byName: profile.full_name,
          title: v.title,
          entryId: entryId!,
        });
      }
    }
  }

  await ensureAwarenessReport(v.cycleId);
  refresh();
  return { ok: true, message: v.ready ? "Saved and ready for the report." : "Saved as a draft.", id: entryId };
}

export async function deleteAwarenessEntry(formData: FormData): Promise<ActionResult> {
  const { supabase } = await viewer();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Missing evidence." };
  const { data, error } = await supabase.from("awareness_entries").delete().eq("id", id.data).select("id");
  if (error || !data?.length) return { ok: false, message: "Couldn't remove it. Included evidence can only be excluded by the chair or secretary." };
  await supabase.from("documents").update({ deleted_at: new Date().toISOString() }).eq("entity_type", "awareness_entry").eq("entity_id", id.data);
  refresh();
  return { ok: true, message: "Evidence removed." };
}

/** A tagged member confirms they took part, or asks to be removed. */
export async function answerAwarenessTag(formData: FormData): Promise<ActionResult> {
  const { profile, supabase } = await viewer();
  const id = uuid.safeParse(formData.get("entryId"));
  if (!id.success) return { ok: false, message: "Missing evidence." };
  const confirmed = formData.get("answer") === "confirm";
  const { data, error } = await supabase
    .from("awareness_entry_members")
    .update({ confirmed })
    .eq("entry_id", id.data)
    .eq("profile_id", profile.id)
    .select("entry_id");
  if (error || !data?.length) return { ok: false, message: "Couldn't record your answer." };
  refresh();
  return { ok: true, message: confirmed ? "Thanks. You're credited on this evidence." : "You've been taken off this evidence." };
}

const curateSchema = z.object({
  id: uuid,
  action: z.enum(["include", "exclude", "restore", "up", "down"]),
  reason: z.string().trim().max(300).optional(),
});

/** Chair, secretary or vice chair: include, exclude (with a reason) or reorder evidence. */
export async function curateAwarenessEntry(formData: FormData): Promise<ActionResult> {
  const { profile, supabase } = await viewer();
  if (!isCurator(profile)) return { ok: false, message: "Only the chair, vice chair or secretary curate the report." };
  const parsed = curateSchema.safeParse({ id: formData.get("id"), action: formData.get("action"), reason: formData.get("reason") || undefined });
  if (!parsed.success) return { ok: false, message: "Invalid request." };
  const { id, action, reason } = parsed.data;

  const { data: entry } = await supabase.from("awareness_entries").select("id, cycle_id, committee_id, kind, sort, status").eq("id", id).maybeSingle();
  if (!entry || entry.committee_id !== profile.committee_id) return { ok: false, message: "That evidence isn't in your committee." };

  if (action === "exclude" && !reason) return { ok: false, message: "Say why it's left out, so the member knows." };

  if (action === "up" || action === "down") {
    const { data: siblings } = await supabase
      .from("awareness_entries")
      .select("id, sort, created_at")
      .eq("cycle_id", entry.cycle_id)
      .eq("committee_id", entry.committee_id)
      .eq("kind", entry.kind)
      .order("sort")
      .order("created_at");
    const list = (siblings ?? []).map((s) => s.id as string);
    const i = list.indexOf(id);
    const j = action === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= list.length) return { ok: true, message: "Already at the edge." };
    [list[i], list[j]] = [list[j], list[i]];
    for (const [index, entryId] of list.entries()) {
      await supabase.from("awareness_entries").update({ sort: index }).eq("id", entryId);
    }
    refresh();
    return { ok: true, message: "Order updated." };
  }

  const patch =
    action === "include"
      ? { status: "included", exclude_reason: null }
      : action === "exclude"
        ? { status: "excluded", exclude_reason: reason }
        : { status: "ready", exclude_reason: null };
  const { error } = await supabase.from("awareness_entries").update(patch).eq("id", id);
  if (error) return { ok: false, message: "Couldn't update it. The report may already be with the officers." };
  refresh();
  return { ok: true, message: action === "exclude" ? "Left out of the report." : "Back in the report." };
}

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

/** One photo per call (compressed in the browser first). */
export async function uploadAwarenessImage(formData: FormData): Promise<Result> {
  const { profile, supabase } = await viewer();
  const entryId = uuid.safeParse(formData.get("entryId"));
  const file = formData.get("file");
  if (!entryId.success || !(file instanceof File)) return { ok: false, message: "Missing photo." };

  const { data: entry } = await supabase
    .from("awareness_entries")
    .select("id, committee_id, author_id, cycle_id")
    .eq("id", entryId.data)
    .maybeSingle();
  if (!entry || entry.committee_id !== profile.committee_id) return { ok: false, message: "That evidence isn't in your committee." };
  if (entry.author_id !== profile.id && !isCurator(profile)) return { ok: false, message: "Add photos to your own evidence." };

  const num = (key: string) => {
    const n = Number(formData.get(key));
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  };

  const stored = await storeDocument({
    supabase,
    ownerId: profile.id,
    committeeId: profile.committee_id,
    entityType: "awareness_entry",
    entityId: entry.id,
    file,
    uploadKind: "image",
    docKind: "image",
    caption: String(formData.get("caption") ?? "").slice(0, 300),
    sort: Number(formData.get("sort")) || 0,
    width: num("width"),
    height: num("height"),
    showsPeople: formData.get("showsPeople") === "true",
    consentConfirmed: formData.get("consent") === "true",
  });
  if (!stored.ok) return stored;
  refresh();
  return {
    ok: true,
    id: stored.id,
    message: stored.duplicateOf ? "Photo added. It looks like the same photo was uploaded before." : "Photo added.",
  };
}

const imageSchema = z.object({
  id: uuid,
  caption: z.string().trim().max(300).optional(),
  showsPeople: z.enum(["true", "false"]).optional(),
  consent: z.enum(["true", "false"]).optional(),
  remove: z.enum(["true"]).optional(),
});

export async function updateAwarenessImage(formData: FormData): Promise<ActionResult> {
  const { supabase } = await viewer();
  const parsed = imageSchema.safeParse({
    id: formData.get("id"),
    caption: formData.get("caption") ?? undefined,
    showsPeople: formData.get("showsPeople") ?? undefined,
    consent: formData.get("consent") ?? undefined,
    remove: formData.get("remove") ?? undefined,
  });
  if (!parsed.success) return { ok: false, message: "Invalid photo update." };
  const v = parsed.data;
  const patch: Record<string, unknown> = {};
  if (v.remove) patch.deleted_at = new Date().toISOString();
  if (v.caption !== undefined) patch.caption = v.caption || null;
  if (v.showsPeople) patch.shows_people = v.showsPeople === "true";
  if (v.consent) patch.consent_confirmed = v.consent === "true";
  const { data, error } = await supabase.from("documents").update(patch).eq("id", v.id).eq("entity_type", "awareness_entry").select("id");
  if (error || !data?.length) return { ok: false, message: "Couldn't update the photo." };
  refresh();
  return { ok: true, message: v.remove ? "Photo removed." : "Photo updated." };
}

// ---------------------------------------------------------------------------
// Sections (one editor at a time)
// ---------------------------------------------------------------------------

async function loadSection(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const { data } = await supabase
    .from("awareness_report_sections")
    .select("id, report_id, key, locked_by, locked_at, body, version, updated_by, awareness_reports!inner(committee_id, status)")
    .eq("id", id)
    .maybeSingle();
  return data as
    | { id: string; report_id: string; key: string; locked_by: string | null; locked_at: string | null; body: unknown; version: number; updated_by: string | null; awareness_reports: { committee_id: string; status: string } }
    | null;
}

/** Start editing a section. Fails if someone else is editing, unless `takeOver`. */
export async function claimAwarenessSection(sectionId: string, takeOver = false): Promise<ActionResult & { holder?: string | null; version?: number; body?: unknown }> {
  const { profile, supabase } = await viewer();
  if (!uuid.safeParse(sectionId).success) return { ok: false, message: "Missing section." };
  const section = await loadSection(supabase, sectionId);
  if (!section) return { ok: false, message: "That section wasn't found." };
  if (!canWriteSection(section, profile.id, { takeOver })) {
    return { ok: false, message: "Someone else is editing this section.", holder: lockHolder(section) };
  }
  const { error } = await supabase
    .from("awareness_report_sections")
    .update({ locked_by: profile.id, locked_at: new Date().toISOString() })
    .eq("id", sectionId);
  if (error) return { ok: false, message: "This report can't be edited right now." };
  return { ok: true, message: "Editing.", version: section.version, body: section.body };
}

export async function releaseAwarenessSection(sectionId: string): Promise<void> {
  const { profile, supabase } = await viewer();
  if (!uuid.safeParse(sectionId).success) return;
  await supabase
    .from("awareness_report_sections")
    .update({ locked_by: null, locked_at: null })
    .eq("id", sectionId)
    .eq("locked_by", profile.id);
  refresh();
}

/** Autosave of a section's text. Keeps the lock fresh while the person types. */
/** `seen` is the version the words were typed on. */
export async function saveAwarenessSection(sectionId: string, bodyJson: string, seen: number): Promise<ActionResult & { version?: number }> {
  const { profile, supabase } = await viewer();
  if (!uuid.safeParse(sectionId).success) return { ok: false, message: "Missing section." };
  let body: unknown;
  try {
    body = JSON.parse(bodyJson);
  } catch {
    return { ok: false, message: "That text couldn't be read." };
  }
  if (!isRichDoc(body) || bodyJson.length > 200_000) return { ok: false, message: "That section is too long to save." };

  const section = await loadSection(supabase, sectionId);
  if (!section) return { ok: false, message: "That section wasn't found." };
  if (!canWriteSection(section, profile.id)) return { ok: false, message: "Someone else took over this section. Copy your text before reloading." };

  // An answer lost on the way back leaves this person one behind their own save, which is no conflict.
  const changed = { ok: false as const, message: "Someone else has changed this section since you opened it, so yours isn't saved. Copy your text, reload the page and add it to theirs." };
  if (section.version !== seen && section.updated_by !== profile.id) return changed;

  const version = section.version + 1;
  const { data: saved, error } = await supabase
    .from("awareness_report_sections")
    .update({ body, version, updated_by: profile.id, locked_by: profile.id, locked_at: new Date().toISOString(), complete: plainText(body).trim().length > 0 })
    .eq("id", sectionId)
    .eq("version", section.version)
    .select("id");
  if (error) return { ok: false, message: "Not saved. The report may already be with the officers." };
  if (!saved?.length) return changed;
  return { ok: true, message: "Saved", version };
}

const fundsSchema = z.object({
  reportId: uuid,
  collected: z.number().min(0).max(MOST_USD),
  spent: z.number().min(0).max(MOST_USD),
});

/** Left empty means nothing. Anything else has to be a number. */
const fundsOf = (f: FormData, name: string, local: Local | null) => (String(f.get(local ? `${name}Local` : name) ?? "").trim() ? (moneyFrom(f, name, local)?.usd ?? Number.NaN) : 0);

export async function saveAwarenessFunds(formData: FormData): Promise<ActionResult> {
  const { profile, supabase } = await viewer();
  if (!isCurator(profile) && profile.position !== "treasurer") {
    return { ok: false, message: "The chair, secretary or treasurer records the funds." };
  }
  const local = localFrom(formData);
  if (local === false) return { ok: false, message: "Fill in the exchange rate." };
  const parsed = fundsSchema.safeParse({
    reportId: formData.get("reportId"),
    collected: fundsOf(formData, "collected", local),
    spent: fundsOf(formData, "spent", local),
  });
  if (!parsed.success) return { ok: false, message: "Check the amounts." };
  const { reportId, collected, spent } = parsed.data;
  const { error } = await supabase.rpc("save_awareness_funds", { p_report: reportId, p_collected: collected, p_spent: spent });
  if (error) return { ok: false, message: guardMessage(error, "The funds couldn't be saved. Try again.") };
  await rememberRate(supabase, local);
  refresh();
  return { ok: true, message: "Funds saved." };
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

const commentSchema = z.object({
  reportId: uuid,
  sectionKey: z.string().regex(/^[a-z0-9_]{2,40}$/).optional(),
  entryId: uuid.optional(),
  parentId: uuid.optional(),
  body: z.string().trim().min(1, "Write a comment first.").max(4000),
  mentions: z.array(uuid).max(20),
});

export async function addAwarenessComment(formData: FormData): Promise<ActionResult> {
  const { profile, supabase } = await viewer();
  const parsed = commentSchema.safeParse({
    reportId: formData.get("reportId"),
    sectionKey: formData.get("sectionKey") || undefined,
    entryId: formData.get("entryId") || undefined,
    parentId: formData.get("parentId") || undefined,
    body: formData.get("body"),
    mentions: formData.getAll("mentions").map(String).filter(Boolean),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the comment." };
  const v = parsed.data;

  const { data: report } = await supabase.from("awareness_reports").select("id, committee_id, status").eq("id", v.reportId).maybeSingle();
  if (!report) return { ok: false, message: "That report wasn't found." };
  const fromOfficer = (profile.platform_role === "officer" || profile.sandbox_view === "officer") && report.committee_id !== profile.committee_id;

  const { error } = await supabase.from("awareness_comments").insert({
    report_id: v.reportId,
    section_key: v.sectionKey ?? null,
    entry_id: v.entryId ?? null,
    parent_id: v.parentId ?? null,
    author_id: profile.id,
    body: v.body,
    mentions: v.mentions,
    from_officer: fromOfficer,
  });
  if (error) return { ok: false, message: "Couldn't post the comment." };

  const href = fromOfficer || report.status !== "accepted" ? `/awareness/report#${v.sectionKey ? `section-${v.sectionKey}` : "comments"}` : "/awareness/report";
  for (const memberId of new Set(v.mentions)) {
    if (memberId === profile.id) continue;
    await notify(supabase, {
      kind: "awareness.comment_mention",
      committeeId: report.committee_id,
      memberId,
      byName: profile.full_name,
      excerpt: v.body.length > 140 ? `${v.body.slice(0, 137)}…` : v.body,
      href,
    });
  }
  refresh();
  return { ok: true, message: "Comment posted." };
}

export async function resolveAwarenessComment(formData: FormData): Promise<ActionResult> {
  const { supabase } = await viewer();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Missing comment." };
  const reopen = formData.get("reopen") === "true";
  const { data, error } = await supabase
    .from("awareness_comments")
    .update({ resolved_at: reopen ? null : new Date().toISOString() })
    .eq("id", id.data)
    .select("id");
  if (error || !data?.length) return { ok: false, message: "Couldn't update the comment." };
  refresh();
  return { ok: true, message: reopen ? "Comment reopened." : "Comment resolved." };
}

// ---------------------------------------------------------------------------
// Sign-off and submission
// ---------------------------------------------------------------------------

async function reportForViewer(supabase: Awaited<ReturnType<typeof createClient>>, committeeId: string) {
  const cycle = await currentCycle(supabase);
  if (!cycle) return null;
  const ctx = await loadReportContext(supabase, cycle, committeeId);
  if (!ctx?.report) return null;
  return ctx;
}

/** Whoever compiled the report sends it to the chair. The checklist must pass. */
export async function requestChairReview(): Promise<ActionResult> {
  const { profile, supabase } = await viewer();
  const ctx = await reportForViewer(supabase, profile.committee_id);
  if (!ctx?.report) return { ok: false, message: "Start the report first." };
  if (!["draft", "returned"].includes(ctx.report.status)) return { ok: false, message: "The report is already with the officers." };
  if (!someoneElseSigns(profile.id, ctx.people)) return { ok: false, message: NOBODY_TO_SIGN };
  const model = composeReport(toReportInput(ctx));
  const check = reportChecklist(model, openCommentCount(ctx));
  if (!check.ready) {
    const first = check.items.find((i) => !i.ok && i.blocking);
    return { ok: false, message: `Not ready yet: ${first?.detail ?? first?.label ?? "see the checklist"}.` };
  }
  const { error } = await supabase
    .from("awareness_reports")
    .update({ internal_status: "chair_review", prepared_by: profile.id, chair_review_note: null })
    .eq("id", ctx.report.id);
  if (error) return { ok: false, message: "Couldn't send it for sign-off. Ask the chair or secretary to send it." };
  await notify(supabase, {
    kind: "awareness.chair_review_requested",
    committeeId: profile.committee_id,
    byName: profile.full_name,
    cycleTitle: ctx.cycle.title,
  });
  refresh();
  return { ok: true, message: "Sent to the chair for sign-off." };
}

/** Undo a report sent for sign-off too early, or by the only person who could sign it. */
export async function takeBackReport(): Promise<ActionResult> {
  const { profile, supabase } = await viewer();
  const ctx = await reportForViewer(supabase, profile.committee_id);
  if (!ctx?.report || ctx.report.internal_status !== "chair_review" || !["draft", "returned"].includes(ctx.report.status)) return { ok: false, message: "It isn't waiting for sign-off any more. Reload the page." };
  if (!isCurator(profile)) return { ok: false, message: "Only the chair or secretary can take it back." };
  const { error } = await supabase.from("awareness_reports").update({ internal_status: "compiling" }).eq("id", ctx.report.id).eq("internal_status", "chair_review");
  if (error) return { ok: false, message: "Couldn't take it back. Try again." };
  refresh();
  return { ok: true, message: "Back with the team." };
}

const decisionSchema = z.object({ decision: z.enum(["approve", "return"]), note: z.string().trim().max(2000).optional() });

/**
 * The chair (or vice chair) approves and sends to the officers, or returns it to
 * the team with a note. The person who prepared it can't approve it.
 */
export async function chairDecision(formData: FormData): Promise<ActionResult> {
  const { profile, supabase } = await viewer();
  const parsed = decisionSchema.safeParse({ decision: formData.get("decision"), note: formData.get("note") || undefined });
  if (!parsed.success) return { ok: false, message: "Choose approve or return." };
  const ctx = await reportForViewer(supabase, profile.committee_id);
  if (!ctx?.report) return { ok: false, message: "There's no report to sign off." };
  const report = ctx.report as ReportRow;
  if (report.internal_status !== "chair_review") return { ok: false, message: "The report hasn't been sent for sign-off." };
  if (!canSignOff(profile, report)) {
    return {
      ok: false,
      message:
        report.prepared_by === profile.id
          ? "You prepared this report, so another chair-level member must approve it."
          : "Only the chair or vice chair can sign off the report.",
    };
  }

  if (parsed.data.decision === "return") {
    if (!parsed.data.note) return { ok: false, message: "Say what needs changing." };
    const { error } = await supabase
      .from("awareness_reports")
      .update({ internal_status: "compiling", chair_review_note: parsed.data.note })
      .eq("id", report.id);
    if (error) return { ok: false, message: "Couldn't return the report." };
    if (report.prepared_by) {
      await notify(supabase, { kind: "awareness.chair_returned", committeeId: profile.committee_id, memberId: report.prepared_by, note: parsed.data.note });
    }
    refresh();
    return { ok: true, message: "Returned to the team with your note." };
  }

  // Approve and submit in one step. The database checks the approver again.
  const { error } = await supabase
    .from("awareness_reports")
    .update({ internal_status: "ready", chair_review_note: null })
    .eq("id", report.id);
  if (error) return { ok: false, message: error.message.includes("prepared") ? "You prepared this report, so another chair-level member must approve it." : "Couldn't approve the report." };
  const { error: submitError } = await supabase
    .from("awareness_reports")
    .update({ status: "submitted", version: (report.version ?? 0) + 1 })
    .eq("id", report.id);
  if (submitError) return { ok: false, message: "Approved, but it couldn't be submitted. Try again." };

  const result = await finaliseSubmission(supabase, report.id, profile.id);
  await notify(supabase, {
    kind: "awareness.submitted",
    committeeId: profile.committee_id,
    committeeName: ctx.committee.name,
    reportId: report.id,
  });
  refresh();
  return {
    ok: true,
    message: result.ok ? "Approved and sent to the IOU SC Officers." : `Sent to the officers. ${result.message}`,
  };
}
