import type { SupabaseClient } from "@supabase/supabase-js";
import { AREAS, peopleIn, toLines, type AreaKey, type AuditLine, type AuditRow, type People } from "@/lib/audit-text";

/**
 * Reads the audit trail as the signed-in person. The database decides what they
 * may see ("audit log read"): officers everything, chairs and secretaries their
 * committee, treasurers the ledger, members what is about them.
 */
const COLUMNS = "id, created_at, actor_id, committee_id, action, entity_type, entity_id, parent_type, parent_id, subject_id, meta";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

// The generated types predate these columns, and the queries below are typed by AuditRow instead.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;

export async function namesFor(supabase: Db, ids: string[]): Promise<People> {
  const people = new Map<string, { name: string; officer: boolean }>();
  for (let i = 0; i < ids.length; i += 500) {
    const { data } = await supabase.rpc("audit_names", { p_ids: ids.slice(i, i + 500) });
    for (const p of (data ?? []) as { id: string; full_name: string; is_officer: boolean }[]) people.set(p.id, { name: p.full_name, officer: p.is_officer });
  }
  return people;
}

/** Everything recorded about one record and what hangs from it, newest first. Throws if it cannot be read. */
export async function loadHistory(supabase: Db, recordId: string, limit = 200): Promise<AuditLine[]> {
  if (!isUuid(recordId)) return [];
  const { data, error } = await supabase
    .from("audit_log")
    .select(COLUMNS)
    .or(`entity_id.eq.${recordId},parent_id.eq.${recordId}`)
    .neq("entity_type", "notification")
    .order("created_at", { ascending: false })
    .order("id")
    .limit(limit);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as AuditRow[];
  return toLines(rows, await namesFor(supabase, peopleIn(rows)));
}

export interface AuditFilters {
  area: AreaKey | null;
  committee: string | null;
  /** Part of a person's name. */
  who: string;
  from: string | null;
  to: string | null;
}

export function readFilters(params: Record<string, string | string[] | undefined>): AuditFilters {
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string).trim() : "");
  return {
    area: Object.hasOwn(AREAS, one("area")) ? (one("area") as AreaKey) : null,
    committee: isUuid(one("committee")) ? one("committee") : null,
    who: one("who").slice(0, 80),
    from: DAY.test(one("from")) && !Number.isNaN(Date.parse(one("from"))) ? one("from") : null,
    to: DAY.test(one("to")) && !Number.isNaN(Date.parse(one("to"))) ? one("to") : null,
  };
}

/** The address for a set of filters, leaving out the empty ones. */
export function filterQuery(f: AuditFilters, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ area: f.area, committee: f.committee, who: f.who, from: f.from, to: f.to, ...extra })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : "";
}

async function auditRows(supabase: Db, f: AuditFilters, offset: number, limit: number, until?: string): Promise<AuditRow[]> {
  let query = supabase.from("audit_log").select(COLUMNS);
  // Every notice is recorded too, but beside the actions that caused them they only add noise.
  if (f.area) query = query.in("entity_type", [...AREAS[f.area].types]);
  else query = query.neq("entity_type", "notification");
  if (f.committee) query = query.eq("committee_id", f.committee);
  // Accra keeps UTC all year, so a day there is a UTC day.
  if (f.from) query = query.gte("created_at", `${f.from}T00:00:00Z`);
  if (f.to) query = query.lt("created_at", new Date(Date.parse(`${f.to}T00:00:00Z`) + 86_400_000).toISOString());
  if (f.who) {
    const { data: found, error } = await supabase
      .from("profiles")
      .select("id")
      .ilike("full_name", `%${f.who.replace(/[\\%_]/g, "\\$&")}%`)
      .limit(100);
    if (error) throw new Error(error.message);
    const ids = ((found ?? []) as { id: string }[]).map((p) => p.id);
    if (!ids.length) return [];
    query = query.or(`actor_id.in.(${ids.join(",")}),subject_id.in.(${ids.join(",")})`);
  }
  if (until) query = query.lte("created_at", until);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + limit - 1);
  if (error) throw new Error(error.message);
  return (data ?? []) as AuditRow[];
}

/** One page of the trail. `more` says whether older entries exist. */
export async function loadAudit(supabase: Db, f: AuditFilters, page: number, size = 100): Promise<{ lines: AuditLine[]; more: boolean }> {
  const found = await auditRows(supabase, f, page * size, size + 1);
  const rows = found.slice(0, size);
  return { lines: toLines(rows, await namesFor(supabase, peopleIn(rows))), more: found.length > size };
}

/** The whole trail for these filters, up to `max` rows, for the spreadsheet. `cut` says there was more. */
export async function collectAudit(supabase: Db, f: AuditFilters, max = 10_000): Promise<{ lines: AuditLine[]; cut: boolean }> {
  // Read up to one moment, so entries written meanwhile cannot shift the pages.
  const until = new Date().toISOString();
  const rows: AuditRow[] = [];
  const step = 900; // under the API's own limit of 1,000 rows a request
  while (rows.length <= max) {
    const part = await auditRows(supabase, f, rows.length, step, until);
    rows.push(...part);
    if (part.length < step) break;
  }
  const kept = rows.slice(0, max);
  return { lines: toLines(kept, await namesFor(supabase, peopleIn(kept))), cut: rows.length > max };
}
