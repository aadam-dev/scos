import type { DocumentEntity } from "@/lib/documents";

/** The document library: one list over every place SCOS keeps files (the `document_library` view). */
export const FOLDERS = {
  evidence: "Evidence",
  receipts: "Receipts",
  meetings: "Meetings",
  awareness: "Awareness",
  events: "Events",
  reports: "Reports",
  archive: "Archive",
} as const;
export type Folder = keyof typeof FOLDERS;
export const PAGE = 40;

export interface LibraryRow {
  id: string;
  source: "documents" | "evidence" | "archive";
  committee_id: string | null;
  owner_id: string | null;
  folder: Folder;
  name: string;
  about: string | null;
  mime: string;
  size_bytes: number | null;
  downloadable: boolean;
  created_at: string;
  entity_type: DocumentEntity;
  entity_id: string | null;
}

export interface LibraryFilters {
  folder: Folder | null;
  q: string;
  committee: string | null;
  page: number;
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

export function readLibraryFilters(params: Record<string, string | string[] | undefined>): LibraryFilters {
  const folder = one(params.folder);
  const committee = one(params.committee);
  return {
    folder: folder in FOLDERS ? (folder as Folder) : null,
    // Commas, brackets and wildcards mean something to the query, so they are left out of the search.
    q: one(params.q).replace(/[%_,()\\*"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80),
    committee: /^[0-9a-f-]{36}$/i.test(committee) ? committee : null,
    page: Math.min(500, Math.max(0, Math.floor(Number(one(params.page))) || 0)),
  };
}

export function libraryHref(f: LibraryFilters, change: Partial<LibraryFilters> = {}): string {
  // Any change but the page itself starts again from the first page.
  const next = { ...f, page: 0, ...change };
  const q = new URLSearchParams();
  if (next.folder) q.set("folder", next.folder);
  if (next.q) q.set("q", next.q);
  if (next.committee) q.set("committee", next.committee);
  if (next.page) q.set("page", String(next.page));
  return `/documents${q.size ? `?${q}` : ""}`;
}

export const fileUrl = (r: Pick<LibraryRow, "source" | "id">, download = false) => `${r.source === "documents" ? `/api/documents/${r.id}` : `/api/library/${r.source}/${r.id}`}${download ? "?download=1" : ""}`;

/** The record a file belongs to, when this person can open one. */
export function recordHref(r: Pick<LibraryRow, "entity_type" | "entity_id">, who: { officer: boolean; admin: boolean }): string | null {
  if (r.entity_type === "meeting" && r.entity_id) return `/meetings/${r.entity_id}`;
  if (r.entity_type === "activity") return who.admin ? "/admin/activities?show=all" : who.officer ? null : "/activities";
  if (r.entity_type === "awareness_report") return who.officer && r.entity_id ? `/officer/awareness/${r.entity_id}` : "/awareness/report";
  if (r.entity_type === "awareness_entry") return who.officer ? null : "/awareness";
  if (r.entity_type === "finance_entry") return who.officer ? null : "/finance";
  return null;
}

export function sizeText(bytes: number | null): string | null {
  if (!bytes) return null;
  return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}
