import { notFound } from "next/navigation";
import { cache } from "react";
import { FUNDING_COLUMNS, LINE_COLUMNS, MESSAGE_COLUMNS, type FundingLine, type FundingRequest, type OfficerMessage } from "@/lib/funding";
import { createClient } from "@/lib/supabase/server";

export type FundingRow = FundingRequest & { committees: { name: string } | null };
export interface FundingRecordData { request: FundingRow; lines: FundingLine[]; messages: OfficerMessage[]; files: { id: string; name: string; created_at: string }[]; spending: { id: string; amount: number; funding_line_id: string | null; note: string | null; receipt: boolean; receiptId: string | null; created_at: string }[] }

const numbers = (r: FundingRow): FundingRow => ({ ...r, asked: Number(r.asked), approved: r.approved === null ? null : Number(r.approved), returned: Number(r.returned), own_share: Number(r.own_share), rate: Number(r.rate), received_amount: r.received_amount === null ? null : Number(r.received_amount) });

/** One request with everything about it. The database shows it only to its own committee's chair, secretary and treasurer, and to officers once it is sent. */
export const fundingRecord = cache(async (id: string): Promise<FundingRecordData> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await createClient();
  const [request, lines, messages, files, spending] = await Promise.all([
    db.from("funding_requests").select(`${FUNDING_COLUMNS}, committees(name)`).eq("id", id).maybeSingle(),
    db.from("funding_lines").select(LINE_COLUMNS).eq("request_id", id).order("sort"),
    db.from("officer_messages").select(MESSAGE_COLUMNS).eq("funding_id", id).order("created_at"),
    db.from("documents").select("id, name, created_at").eq("entity_type", "funding_request").eq("entity_id", id).is("deleted_at", null).order("created_at"),
    db.from("finance_entries").select("id, amount, funding_line_id, note, receipt_path, created_at").eq("funding_id", id).eq("entry_type", "out").not("funding_line_id", "is", null).order("created_at"),
  ]);
  if (request.error) throw new Error("The funding request could not be read.");
  if (!request.data) notFound();
  const spent = spending.data ?? [];
  const { data: receipts } = spent.length ? await db.from("documents").select("id, entity_id").eq("entity_type", "finance_entry").is("deleted_at", null).in("entity_id", spent.map((s) => s.id)) : { data: [] };
  return {
    request: numbers(request.data as unknown as FundingRow),
    lines: (lines.data ?? []).map((l) => ({ ...l, quantity: Number(l.quantity), unit_cost: Number(l.unit_cost), usd: Number(l.usd), approved: l.approved === null ? null : Number(l.approved) })) as FundingLine[],
    messages: (messages.data ?? []) as OfficerMessage[],
    files: files.data ?? [],
    spending: spent.map((s) => ({ created_at: s.created_at, receiptId: receipts?.find((r) => r.entity_id === s.id)?.id ?? null, id: s.id, amount: Number(s.amount), funding_line_id: s.funding_line_id, note: s.note, receipt: Boolean(s.receipt_path) || Boolean(receipts?.some((r) => r.entity_id === s.id)) })),
  };
});

/** Every request the reader may see, newest first. */
export async function fundingList(committeeId?: string): Promise<FundingRow[]> {
  let q = (await createClient()).from("funding_requests").select(`${FUNDING_COLUMNS}, committees(name)`).order("created_at", { ascending: false }).limit(1000);
  if (committeeId) q = q.eq("committee_id", committeeId);
  const { data, error } = await q;
  if (error) throw new Error("The funding requests could not be read.");
  return (data as unknown as FundingRow[]).map(numbers);
}
