import type { SupabaseClient } from "@supabase/supabase-js";
import { safeRows } from "@/lib/ops";

export interface Mate {
  id: string;
  full_name: string;
}
/** Active members of the committee, by name, for "who follows up". */
export async function committeeMates(supabase: SupabaseClient): Promise<Mate[]> {
  const list = await safeRows<Mate>(() => supabase.rpc("committee_directory", { p_committee: null }));
  return list.sort((a, b) => a.full_name.localeCompare(b.full_name));
}
export const nameMap = (list: Mate[]) => new Map(list.map((m) => [m.id, m.full_name]));
