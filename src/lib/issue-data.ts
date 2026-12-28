import { notFound } from "next/navigation";
import { MESSAGE_COLUMNS, type OfficerMessage } from "@/lib/funding";
import { REQUEST_COLUMNS, type OfficerRequest } from "@/lib/requests";
import { createClient } from "@/lib/supabase/server";

/** An issue and what has been said. The database shows it only to whoever sent it, their chair and secretary, and the officers. */
export async function loadIssue(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await createClient();
  const [request, messages] = await Promise.all([
    db.from("officer_requests").select(`${REQUEST_COLUMNS}, committees(name)`).eq("id", id).eq("kind", "issue").maybeSingle(),
    db.from("officer_messages").select(MESSAGE_COLUMNS).eq("request_id", id).order("created_at"),
  ]);
  if (request.error) throw new Error("The issue could not be read.");
  if (!request.data) notFound();
  return { issue: request.data as unknown as OfficerRequest & { committees: { name: string } | null }, messages: (messages.data ?? []) as OfficerMessage[] };
}
