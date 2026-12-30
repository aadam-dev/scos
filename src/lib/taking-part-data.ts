import "server-only";
import type { PartCounts, PartRow, PersonPart } from "@/lib/taking-part";
import { createClient } from "@/lib/supabase/server";

/** Everyone in one committee. The database answers only its chair, its secretary and SC Officers. */
export async function peopleStanding(committeeId: string): Promise<PersonPart[] | null> {
  const { data, error } = await (await createClient()).rpc("people_standing", { p_committee: committeeId });
  if (error) console.error("people_standing", error.message);
  return error ? null : ((data ?? []) as PersonPart[]);
}
export async function myStanding(): Promise<PartRow | null> {
  const { data, error } = await (await createClient()).rpc("my_standing");
  if (error) console.error("my_standing", error.message);
  return ((data ?? []) as PartRow[])[0] ?? null;
}
export async function standingCounts(): Promise<Map<string, PartCounts>> {
  const { data, error } = await (await createClient()).rpc("standing_counts");
  if (error) console.error("standing_counts", error.message);
  return new Map(((data ?? []) as PartCounts[]).map((c) => [c.committee_id, c]));
}
