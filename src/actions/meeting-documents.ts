"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DOCUMENTS_BUCKET, sha256Hex } from "@/lib/documents";
import { requireProfile } from "@/lib/profile";
import { checkUpload, looksLike, WRONG_CONTENT } from "@/lib/security/uploads";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

/**
 * Meeting documents (agendas, reports, slides, previous minutes) up to 25 MB.
 * Server actions are capped at 4 MB, so the browser uploads straight to the
 * private bucket with a one-use signed link, then the server checks the stored
 * file (type, size, checksum) and records it. Only organisers can do either.
 */

const prepareSchema = z.object({
  meetingId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  type: z.string().max(120),
  size: z.number().int().positive(),
});

export type PreparedUpload = { ok: true; docId: string; path: string; token: string } | { ok: false; message: string };

async function managedMeeting(meetingId: string) {
  const supabase = await createClient();
  const { data: manage } = await supabase.rpc("can_manage_meeting", { p_meeting: meetingId });
  if (!manage) return null;
  const { data: meeting } = await supabase.from("meetings").select("id, committee_id").eq("id", meetingId).maybeSingle();
  return meeting ? { supabase, meeting } : null;
}

export async function prepareMeetingDocument(input: { meetingId: string; name: string; type: string; size: number }): Promise<PreparedUpload> {
  const parsed = prepareSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "That file can't be added." };
  await requireProfile();
  const ctx = await managedMeeting(parsed.data.meetingId);
  if (!ctx) return { ok: false, message: "Only the meeting's organisers can add documents." };
  const checked = checkUpload({ name: parsed.data.name, size: parsed.data.size, type: parsed.data.type }, "document");
  if (!checked.ok) return checked;

  const docId = crypto.randomUUID();
  const path = `${ctx.meeting.committee_id}/meeting/${docId}.${checked.ext}`;
  const { data, error } = await createAdminClient().storage.from(DOCUMENTS_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { ok: false, message: "Uploads aren't available right now. Try again." };
  return { ok: true, docId, path, token: data.token };
}

const recordSchema = z.object({
  meetingId: z.string().uuid(),
  docId: z.string().uuid(),
  path: z.string().max(300),
  name: z.string().trim().min(1).max(200),
  type: z.string().max(120),
  access: z.enum(["committee", "participants", "officers"]),
  downloadable: z.boolean(),
});

export async function recordMeetingDocument(input: z.input<typeof recordSchema>): Promise<ActionResult> {
  const parsed = recordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "That file can't be added." };
  const { meetingId, docId, path, name, type, access, downloadable } = parsed.data;
  const profile = await requireProfile();
  const ctx = await managedMeeting(meetingId);
  if (!ctx) return { ok: false, message: "Only the meeting's organisers can add documents." };

  const checked = checkUpload({ name, size: 1, type }, "document");
  if (!checked.ok) return checked;
  // The path must be the one this meeting's committee was given, for this document.
  if (path !== `${ctx.meeting.committee_id}/meeting/${docId}.${checked.ext}`) return { ok: false, message: "That upload doesn't match. Try again." };

  const admin = createAdminClient();
  // Already filed: a repeated save succeeds quietly, and nothing below may remove a file that is on record.
  const { data: filed } = await admin.from("documents").select("owner_id, entity_id").eq("id", docId).maybeSingle();
  if (filed) return filed.owner_id === profile.id && filed.entity_id === meetingId ? { ok: true, message: `${name} added.` } : { ok: false, message: "That upload doesn't match. Try again." };
  const { data: blob, error: readError } = await admin.storage.from(DOCUMENTS_BUCKET).download(path);
  if (readError || !blob) return { ok: false, message: "The file didn't arrive. Try again." };
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const sized = checkUpload({ name, size: bytes.byteLength, type }, "document");
  if (!sized.ok) {
    await admin.storage.from(DOCUMENTS_BUCKET).remove([path]);
    return sized;
  }
  if (!looksLike(bytes, checked.mime)) {
    await admin.storage.from(DOCUMENTS_BUCKET).remove([path]);
    return { ok: false, message: WRONG_CONTENT };
  }

  const { error } = await ctx.supabase.from("documents").insert({
    id: docId,
    committee_id: ctx.meeting.committee_id,
    owner_id: profile.id,
    entity_type: "meeting",
    entity_id: meetingId,
    kind: "document",
    storage_backend: "supabase",
    storage_bucket: DOCUMENTS_BUCKET,
    storage_ref: path,
    name,
    mime: checked.mime,
    size_bytes: bytes.byteLength,
    sha256: sha256Hex(bytes),
    access,
    downloadable,
  });
  if (error) {
    // 23505: two saves arrived together and the other one filed it.
    if (error.code === "23505") return { ok: true, message: `${name} added.` };
    await admin.storage.from(DOCUMENTS_BUCKET).remove([path]);
    return { ok: false, message: "The file uploaded but couldn't be recorded. Try again." };
  }
  revalidatePath(`/meetings/${meetingId}`);
  return { ok: true, message: `${name} added.` };
}

export async function removeMeetingDocument(formData: FormData): Promise<ActionResult> {
  const meetingId = z.string().uuid().safeParse(formData.get("meetingId"));
  const docId = z.string().uuid().safeParse(formData.get("documentId"));
  if (!meetingId.success || !docId.success) return { ok: false, message: "Invalid document." };
  await requireProfile();
  const ctx = await managedMeeting(meetingId.data);
  if (!ctx) return { ok: false, message: "Only the meeting's organisers can remove documents." };
  // The database records this, and the upload, in the meeting's history.
  // Soft delete: the file is kept for the record and can be restored by an administrator.
  const { data, error } = await ctx.supabase
    .from("documents")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", docId.data)
    .eq("entity_type", "meeting")
    .eq("entity_id", meetingId.data)
    .select("id");
  if (error || !data?.length) return { ok: false, message: "That document couldn't be removed." };
  revalidatePath(`/meetings/${meetingId.data}`);
  return { ok: true, message: "Removed from the meeting." };
}
