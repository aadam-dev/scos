import type { SupabaseClient } from "@supabase/supabase-js";
import { hours } from "@/lib/dates";

/**
 * Certificates and their codes. A certificate states hours that are marked as
 * reviewed by IOU; the database works them out (issue_certificate) and answers
 * the public check (check_certificate).
 */
export interface Certificate {
  id: string;
  code: string;
  member_id: string | null;
  committee_id: string | null;
  member_name: string;
  committee_name: string;
  period_start: string;
  period_end: string;
  minutes: number;
  logs: number;
  issued_at: string;
  withdrawn_at: string | null;
  withdrawn_reason: string | null;
}

export type Standing = "valid" | "changed" | "withdrawn";
export interface CheckedCertificate {
  standing: Standing;
  member_name: string;
  committee_name: string;
  period_start: string;
  period_end: string;
  minutes: number;
  issued_at: string;
  withdrawn_at: string | null;
  /** A later certificate for the same semester exists. This one is still true. */
  newer: boolean;
}

const CODE = /^[0-9A-HJKMNP-TV-Z]{12}$/;

/** What somebody typed, as a code: spaces, dashes and case ignored, and O, I and L read as the digits they look like. */
export function readCode(typed: unknown): string | null {
  if (typeof typed !== "string" || typed.length > 100) return null;
  const code = typed.toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return CODE.test(code) ? code : null;
}

/** 7K2M9QXR4TBD reads 7K2M-9QXR-4TBD. */
export const showCode = (code: string) => code.replace(/(.{4})(?=.)/g, "$1-");

/** Where the QR code leads. The site's own address, never the one a request claims to come from. */
export const checkUrl = (code: string) => `${(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "")}/verify/${showCode(code)}`;

const CODES = { no_reviewed_hours: "none", withdrawn: "withdrawn", no_semester: "none" } as const;
export type IssueResult = { ok: true; certificate: Certificate } | { ok: false; why: "none" | "withdrawn" | "failed" };

export async function issueCertificate(supabase: SupabaseClient): Promise<IssueResult> {
  const { data, error } = await supabase.rpc("issue_certificate");
  if (!error && data) return { ok: true, certificate: data as Certificate };
  const why = CODES[error?.message as keyof typeof CODES];
  if (!why) console.error("[certificate] could not be issued", error?.message);
  return { ok: false, why: why ?? "failed" };
}

export interface MyCertificate {
  ready: boolean;
  text: string;
  /** The code of the one they already have, in fours, while it stands. */
  code: string | null;
}

/** What a member can do about their certificate this semester, in a sentence. The database has the last word. */
export async function myCertificate(supabase: SupabaseClient, me: { id: string; committee_id: string | null }): Promise<MyCertificate> {
  const no = (text: string): MyCertificate => ({ ready: false, text, code: null });
  const { data: term } = await supabase.from("committees").select("semester_start, semester_end").eq("id", me.committee_id ?? "").maybeSingle();
  if (!term?.semester_start || !term.semester_end) return no("Your committee has not set its semester dates yet. Ask your chair.");
  const [logs, certs] = await Promise.all([
    supabase
      .from("activity_participants")
      .select("claimed_minutes, activities!inner(date, lifecycle_status, committee_id)")
      .eq("member_id", me.id)
      .eq("activities.committee_id", me.committee_id!)
      .eq("activities.lifecycle_status", "iou_reviewed")
      .gte("activities.date", term.semester_start)
      .lte("activities.date", term.semester_end),
    supabase.from("certificates").select("code, minutes, withdrawn_at, withdrawn_reason").eq("member_id", me.id).eq("committee_id", me.committee_id!).eq("period_start", term.semester_start).eq("period_end", term.semester_end).order("issued_at", { ascending: false }).limit(1),
  ]);
  if (logs.error || certs.error) return no("Your certificate could not be loaded. Reload the page to try again.");
  const minutes = (logs.data as { claimed_minutes: number | null }[]).reduce((n, l) => n + Math.max(0, Number(l.claimed_minutes ?? 0)), 0);
  if (!minutes) return no("You can download one once IOU has reviewed some of your hours this semester.");
  const last = certs.data[0] as Pick<Certificate, "code" | "minutes" | "withdrawn_at" | "withdrawn_reason"> | undefined;
  if (last?.withdrawn_at && last.minutes === minutes) return no(`Your certificate was withdrawn. Reason: ${last.withdrawn_reason}. Ask your chair about it.`);
  return {
    ready: true,
    text: `A one-page record of the ${hours(minutes)} ${minutes === 60 ? "hour" : "hours"} IOU has reviewed this semester, with a code anyone can check.`,
    code: last && !last.withdrawn_at ? showCode(last.code) : null,
  };
}
