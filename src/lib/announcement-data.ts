import type { SupabaseClient } from "@supabase/supabase-js";
import type { Message, Reach, Receipt } from "@/lib/announcements";
import { createClient } from "@/lib/supabase/server";

const FIELDS = "id, scope, committee_id, title, body, published_at, created_at, created_by, audience, committee_ids, ask, urgent, happens_at, link, reply_by, withdrawn_at";

/** Messages still waiting for this person's reply: not withdrawn, and not already started. */
export function waitingMessages(db: SupabaseClient, profileId: string, countOnly = false) {
  return db
    .from("announcement_recipients")
    .select("announcement_id, announcements!inner(id, title, ask, urgent, happens_at, reply_by)", countOnly ? { count: "exact", head: true } : undefined)
    .eq("profile_id", profileId)
    .is("replied_at", null)
    .neq("announcements.ask", "none")
    .is("announcements.withdrawn_at", null)
    .or(`happens_at.is.null,happens_at.gt.${new Date().toISOString()}`, { referencedTable: "announcements" });
}

/** The latest messages this person may read, with what they did about each. */
export async function messagesFor(profileId: string, { officer = false, committeeId = null as string | null, sentOnly = false } = {}) {
  const db = await createClient();
  let query = db.from("announcements").select(FIELDS).order("published_at", { ascending: false }).limit(60);
  if (sentOnly) query = query.eq("scope", "global");
  // Officers may read every committee's messages, but their own list isn't the place for them.
  else if (officer) query = committeeId ? query.or(`scope.eq.global,committee_id.eq.${committeeId}`) : query.eq("scope", "global");
  const [messages, mine] = await Promise.all([query, db.from("announcement_recipients").select("announcement_id, opened_at, reply, note, replied_at").eq("profile_id", profileId).order("announcement_id").limit(1000)]);
  if (messages.error || mine.error) throw new Error("The messages could not be read.");
  const receipts = new Map((mine.data as (Receipt & { announcement_id: string })[]).map((r) => [r.announcement_id, r]));
  return (messages.data as Message[]).map((m) => ({ ...m, mine: receipts.get(m.id) ?? null }));
}

const num = <T extends object>(row: T) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v])) as T;

/** Counted by the database as the person asking, so a chair only ever counts their own committee. */
export async function reachOfAll() {
  const { data, error } = await (await createClient()).rpc("announcement_reach");
  if (error) throw new Error("The reach could not be counted.");
  return new Map((data as (Reach & { announcement_id: string })[]).map((r) => [r.announcement_id, num(r)]));
}

export interface CommitteeReach extends Reach {
  committee_id: string | null;
  name: string;
  opened_in_a_day: number;
}
export async function reachByCommittee(id: string) {
  const { data, error } = await (await createClient()).rpc("announcement_reach_by_committee", { p_id: id });
  if (error) throw new Error("The reach could not be counted.");
  return (data as CommitteeReach[]).map(num);
}

export interface Keeping {
  committee_id: string | null;
  name: string;
  sent: number;
  opened: number;
  asked: number;
  replied: number;
}
export async function committeesKeepingUp(days = 90) {
  const { data, error } = await (await createClient()).rpc("committee_reach", { p_days: days });
  if (error) throw new Error("The reach could not be counted.");
  return (data as Keeping[]).map(num);
}

/** How many people each choice in "Who is it for?" would reach today. */
export async function audienceSizes(senderId: string) {
  const db = await createClient();
  const { data: sender } = await db.from("profiles").select("sandbox_view").eq("id", senderId).maybeSingle();
  const practice = Boolean(sender?.sandbox_view);
  const [people, committees] = await Promise.all([
    db.from("profiles").select("id, committee_id, role").eq("membership_status", "active").order("id").limit(10_000),
    practice
      ? db.from("committees").select("id, name").eq("is_sandbox", true).order("name")
      : db.from("committees").select("id, name").eq("is_active", true).eq("is_sandbox", false).order("name"),
  ]);
  if (people.error || committees.error) throw new Error("The committees could not be read.");
  const others = (people.data as { id: string; committee_id: string | null; role: string }[]).filter((p) => p.id !== senderId);
  const size = new Map<string, number>();
  for (const p of others) if (p.committee_id) size.set(p.committee_id, (size.get(p.committee_id) ?? 0) + 1);
  return {
    everyone: others.length,
    leads: others.filter((p) => p.committee_id && ["chair", "secretary"].includes(p.role)).length,
    committees: (committees.data as { id: string; name: string }[]).map((c) => ({ id: c.id, name: c.name.replace(/ Student Committee$/, ""), people: size.get(c.id) ?? 0 })),
  };
}
