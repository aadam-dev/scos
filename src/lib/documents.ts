/**
 * The shared documents record (gap G-09). Every file SCOS keeps from now on is a
 * `documents` row plus an object in the private `documents` bucket.
 *
 * - Uploads: the file is checked (type, size), hashed, stored with the service
 *   role, then recorded as the signed-in person so RLS decides who may record what.
 * - Downloads: /api/documents/[id] reads the row as the signed-in person (RLS is the
 *   access rule), streams the object with the service role, and audits the download.
 * - `storage_backend` lets a Google Drive store slot in later without changing callers.
 */
import { createHash } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUpload, looksLike, WRONG_CONTENT, type UploadKind } from "@/lib/security/uploads";

export const DOCUMENTS_BUCKET = "documents";

export type DocumentEntity =
  | "awareness_entry"
  | "awareness_report"
  | "awareness_programme"
  | "meeting"
  | "event"
  | "activity"
  | "finance_entry"
  | "funding_request"
  | "committee"
  | "programme";

export interface StoreDocumentInput {
  supabase: SupabaseClient;
  ownerId: string;
  committeeId: string | null;
  entityType: DocumentEntity;
  entityId: string;
  file: File | { name: string; type: string; size: number; arrayBuffer(): Promise<ArrayBuffer> };
  uploadKind: UploadKind;
  docKind?: "image" | "evidence" | "document" | "report_pdf" | "export";
  caption?: string | null;
  sort?: number;
  width?: number | null;
  height?: number | null;
  showsPeople?: boolean;
  consentConfirmed?: boolean;
  /** `admins`: the chair, the secretary and the officers. */
  access?: "participants" | "committee" | "officers" | "admins";
}

export type StoreResult = { ok: true; id: string; sha256: string; duplicateOf: string | null } | { ok: false; message: string };

export function sha256Hex(bytes: ArrayBuffer | Uint8Array): string {
  return createHash("sha256").update(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).digest("hex");
}

export async function storeDocument(input: StoreDocumentInput): Promise<StoreResult> {
  const checked = checkUpload(input.file, input.uploadKind);
  if (!checked.ok) return checked;

  const bytes = new Uint8Array(await input.file.arrayBuffer());
  if (!looksLike(bytes, checked.mime)) return { ok: false, message: WRONG_CONTENT };
  const sha256 = sha256Hex(bytes);
  const folder = input.committeeId ?? "global";
  const id = crypto.randomUUID();
  const ref = `${folder}/${input.entityType}/${id}.${checked.ext}`;

  // Same file already recorded for this committee? Keep both, but say so.
  let duplicateOf: string | null = null;
  if (input.committeeId) {
    const { data: dup } = await input.supabase
      .from("documents")
      .select("id")
      .eq("committee_id", input.committeeId)
      .eq("sha256", sha256)
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle();
    duplicateOf = dup?.id ?? null;
  }

  const admin = createAdminClient();
  const { error: uploadError } = await admin.storage
    .from(DOCUMENTS_BUCKET)
    .upload(ref, bytes, { contentType: checked.mime, upsert: false });
  if (uploadError) return { ok: false, message: "The file didn't upload. Check your connection and try again." };

  const { error } = await input.supabase.from("documents").insert({
    id,
    committee_id: input.committeeId,
    owner_id: input.ownerId,
    entity_type: input.entityType,
    entity_id: input.entityId,
    kind: input.docKind ?? (checked.mime.startsWith("image/") ? "image" : "document"),
    storage_backend: "supabase",
    storage_bucket: DOCUMENTS_BUCKET,
    storage_ref: ref,
    name: input.file.name.slice(0, 200) || `file.${checked.ext}`,
    mime: checked.mime,
    size_bytes: bytes.byteLength,
    sha256,
    width: input.width ?? null,
    height: input.height ?? null,
    caption: input.caption?.trim() || null,
    sort: input.sort ?? 0,
    shows_people: Boolean(input.showsPeople),
    consent_confirmed: Boolean(input.consentConfirmed),
    access: input.access ?? "committee",
  });

  if (error) {
    await admin.storage.from(DOCUMENTS_BUCKET).remove([ref]);
    return { ok: false, message: "The file uploaded but couldn't be recorded. Try again." };
  }
  return { ok: true, id, sha256, duplicateOf };
}

/** Write bytes the server produced itself (a generated PDF) as a document. */
export async function storeGeneratedDocument(
  input: Omit<StoreDocumentInput, "file" | "uploadKind"> & { name: string; mime: string; bytes: Uint8Array },
): Promise<StoreResult> {
  const sha256 = sha256Hex(input.bytes);
  const id = crypto.randomUUID();
  const ext = input.mime === "application/pdf" ? "pdf" : input.mime.includes("spreadsheet") ? "xlsx" : "bin";
  const ref = `${input.committeeId ?? "global"}/${input.entityType}/${id}.${ext}`;
  const admin = createAdminClient();
  const { error: uploadError } = await admin.storage
    .from(DOCUMENTS_BUCKET)
    .upload(ref, input.bytes, { contentType: input.mime, upsert: false });
  if (uploadError) return { ok: false, message: "The generated file couldn't be stored." };
  const { error } = await input.supabase.from("documents").insert({
    id,
    committee_id: input.committeeId,
    owner_id: input.ownerId,
    entity_type: input.entityType,
    entity_id: input.entityId,
    kind: input.docKind ?? "report_pdf",
    storage_ref: ref,
    name: input.name,
    mime: input.mime,
    size_bytes: input.bytes.byteLength,
    sha256,
    access: input.access ?? "committee",
  });
  if (error) {
    await admin.storage.from(DOCUMENTS_BUCKET).remove([ref]);
    return { ok: false, message: "The generated file couldn't be recorded." };
  }
  return { ok: true, id, sha256, duplicateOf: null };
}

/** Read an object's bytes with the service role. Call only after an RLS read of its row. */
export async function readDocumentBytes(row: { storage_bucket: string; storage_ref: string }): Promise<Uint8Array | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(row.storage_bucket).download(row.storage_ref);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

/** The app URL for a document: always through the access-checked route. */
export function documentUrl(id: string, opts: { download?: boolean; thumb?: boolean } = {}): string {
  const q = new URLSearchParams();
  if (opts.download) q.set("download", "1");
  return `/api/documents/${id}${q.size ? `?${q}` : ""}`;
}
