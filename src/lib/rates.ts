import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { CURRENCY, roundRate, toUsd, typedNumber, type Rate } from "@/lib/money";

/** The committee's own exchange rates, newest first. Empty for anyone who can't see the money. */
export async function committeeRates(db: SupabaseClient, committeeId: string | null): Promise<Rate[]> {
  if (!committeeId) return [];
  const { data } = await db.from("committee_rates").select("currency, per_usd, checked_on").eq("committee_id", committeeId).order("checked_on", { ascending: false });
  return (data ?? []) as Rate[];
}

const rateSchema = z.object({ currency: z.string().regex(/^[A-Z]{3}$/).refine((c) => c !== CURRENCY), rate: z.number().transform(roundRate).pipe(z.number().positive().max(100_000_000)) });
export interface Local { currency: string; rate: number }
/** The currency and rate a form was filled in with. Null when it was in dollars; false when the rate is missing or wrong. */
export function localFrom(f: FormData): Local | null | false {
  if (!f.get("localCurrency")) return null;
  const r = rateSchema.safeParse({ currency: f.get("localCurrency"), rate: typedNumber(f.get("rate")) });
  return r.success && r.data;
}
/** One amount from the form in dollars. Worked out again here, never taken from the page. Null when it was left empty or is not a number. */
export function moneyFrom(f: FormData, name: string, local: Local | null): { usd: number; local: number | null } | null {
  const typed = typedNumber(f.get(local ? `${name}Local` : name));
  if (!Number.isFinite(typed) || typed < 0) return null;
  if (!local) return { usd: Math.round(typed * 100) / 100, local: null };
  return typed === 0 ? { usd: 0, local: 0 } : { usd: toUsd(typed, local.rate) ?? 0, local: typed };
}
/** Keep the rate for next time. Someone who can't set it for the committee has still used it, so a refusal is not a failure. */
export async function rememberRate(db: SupabaseClient, local: Local | null) {
  if (local) await db.rpc("save_rate", { p_currency: local.currency, p_per_usd: local.rate });
}
