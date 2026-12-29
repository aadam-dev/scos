"use server";

import { notify } from "@/lib/notify";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { localInputToUtc } from "@/lib/meetings/time";
import { guardMessage } from "@/lib/ops";
import { createClient } from "@/lib/supabase/server";
import { requireAdminProfile, requireProfile } from "@/lib/profile";
import type { ActionResult } from "@/lib/types";

const eventSchema = z.object({
  title: z.string().trim().min(3).max(200),
  summary: z.string().min(10).max(4000),
  eventType: z.enum([
    "webinar",
    "workshop",
    "outreach",
    "meeting",
    "training",
    "fundraiser",
    "social",
    "other",
  ]),
  startsAt: z.string().min(1),
  endsAt: z.string().optional(),
  timezone: z.string().default("Africa/Accra"),
  location: z.string().max(300).optional(),
  joinUrl: z.url({ protocol: /^https?$/, error: "The joining link must start with https://" }).max(1000).optional(),
  hoursSuggest: z.coerce.number().optional(),
  audience: z.string().trim().max(200).optional(),
  registrationUrl: z.url({ protocol: /^https?$/, error: "The registration link must start with https://" }).max(1000).optional(),
  contactEmail: z.email("Check the email for questions.").max(254).optional(),
  publish: z.boolean().optional(),
});

function revalidateEvents() {
  revalidatePath("/events");
  revalidatePath("/my-events");
  revalidatePath("/admin/events");
}

/** An event for one committee tells that committee; one with no committee tells everyone. */
async function tellAboutEvent(supabase: Awaited<ReturnType<typeof createClient>>, event: { id: string; title: string; starts_at: string | null; committee_id: string | null }, what: "published" | "cancelled") {
  const about = { committeeId: event.committee_id, eventId: event.id, title: event.title };
  const when = event.starts_at ? new Date(event.starts_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Accra" }) : "Date to be confirmed";
  await notify(supabase, what === "cancelled" ? { kind: "event.cancelled", ...about } : { kind: "event.published", ...about, when });
}

export async function createEvent(formData: FormData): Promise<ActionResult> {
  const profile = await requireAdminProfile();
  const parsed = eventSchema.safeParse({
    title: formData.get("title"),
    summary: formData.get("summary"),
    eventType: formData.get("eventType") || formData.get("format") || "webinar",
    startsAt: formData.get("startsAt"),
    endsAt: formData.get("endsAt") || undefined,
    timezone: formData.get("timezone") || "Africa/Accra",
    location: formData.get("location") || undefined,
    joinUrl: formData.get("joinUrl") || undefined,
    audience: formData.get("audience") || undefined,
    registrationUrl: formData.get("registrationUrl") || undefined,
    contactEmail: formData.get("contactEmail") || undefined,
    hoursSuggest: formData.get("hoursSuggest") || formData.get("hoursCreditMinutes") || undefined,
    publish: formData.get("published") === "on",
  });
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const say: Record<string, string> = { title: "Give the event a name.", summary: "Say a little more about what will happen.", joinUrl: "The joining link must be a full address starting with https://.", registrationUrl: "The registration link must be a full address starting with https://.", contactEmail: "Check the email for questions." };
    return { ok: false, message: say[String(first?.path[0])] ?? "Check the event form and try again." };
  }
  const { timezone } = parsed.data;
  let startsAt: string | null = null;
  let endsAt: string | null = null;
  try {
    startsAt = localInputToUtc(parsed.data.startsAt, timezone);
    endsAt = parsed.data.endsAt ? localInputToUtc(parsed.data.endsAt, timezone) : null;
  } catch {
    return { ok: false, message: "That time zone isn't recognised. Try one like Africa/Accra." };
  }
  if (!startsAt) return { ok: false, message: "Choose when it starts." };
  if (endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) return { ok: false, message: "It has to end after it starts." };

  const supabase = await createClient();
  const global = profile.platform_role === "officer" && formData.get("global") === "on";
  const { data: event, error } = await supabase.from("events").insert({
    committee_id: global ? null : profile.committee_id,
    title: parsed.data.title,
    summary: parsed.data.summary,
    event_type: parsed.data.eventType,
    status: parsed.data.publish ? "scheduled" : "draft",
    published: Boolean(parsed.data.publish),
    starts_at: startsAt,
    ends_at: endsAt,
    timezone: parsed.data.timezone,
    location: parsed.data.location || null,
    audience: parsed.data.audience ?? null,
    registration_url: parsed.data.registrationUrl ?? null,
    contact_email: parsed.data.contactEmail ?? null,
    join_url: parsed.data.joinUrl || null,
    hours_suggest: parsed.data.hoursSuggest ?? null,
    created_by: profile.id,
  }).select("id, title, starts_at, committee_id").single();
  if (error) return { ok: false, message: guardMessage(error, "The event couldn't be saved. Try again.") };
  if (parsed.data.publish) await tellAboutEvent(supabase, event, "published");
  revalidateEvents();
  return { ok: true, message: parsed.data.publish ? "Event published. Members have been told." : "Event saved as a draft. Publish it when you're ready." };
}

export async function publishEvent(formData: FormData): Promise<ActionResult> {
  await requireAdminProfile();
  const id = String(formData.get("eventId") || formData.get("id") || "");
  const intent = String(formData.get("intent") || "publish");
  if (!id) return { ok: false, message: "Missing event." };
  const patch =
    intent === "cancel"
      ? { published: false, status: "cancelled" as const }
      : intent === "unpublish"
        ? { published: false, status: "draft" as const }
        : { published: true, status: "scheduled" as const };
  const supabase = await createClient();
  const { data: event, error } = await supabase
    .from("events")
    .update(patch)
    .eq("id", id)
    .select("id, title, starts_at, committee_id")
    .single();
  if (error) return { ok: false, message: guardMessage(error, "That didn't save. Try again.") };
  if (event && intent !== "unpublish") {
    await tellAboutEvent(supabase, event, intent === "cancel" ? "cancelled" : "published");
  }
  revalidateEvents();
  return {
    ok: true,
    message: intent === "cancel" ? "Event cancelled." : intent === "unpublish" ? "Event unpublished." : "Event published.",
  };
}

export async function rsvpEvent(formData: FormData): Promise<ActionResult> {
  const profile = await requireProfile();
  const eventId = String(formData.get("eventId") || "");
  const raw = String(formData.get("status") || "going");
  const status = raw === "maybe" ? "interested" : raw === "declined" ? "cancelled" : raw;
  if (!["going", "interested", "cancelled"].includes(status)) {
    return { ok: false, message: "Choose going, interested, or cancelled." };
  }
  if (!eventId) return { ok: false, message: "Missing event." };
  const supabase = await createClient();
  const { error } = await supabase.from("event_rsvps").upsert(
    { event_id: eventId, profile_id: profile.id, status },
    { onConflict: "event_id,profile_id" }
  );
  if (error) return { ok: false, message: error.message };
  revalidateEvents();
  return { ok: true, message: "RSVP recorded." };
}

export async function markAttendance(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdminProfile();
  const eventId = String(formData.get("eventId") || "");
  const profileId = String(formData.get("profileId") || formData.get("memberId") || "");
  const attended = formData.get("attended") === "on" || formData.get("attended") === "true";
  if (!eventId || !profileId) return { ok: false, message: "Missing RSVP target." };
  const supabase = await createClient();
  const { error } = await supabase.from("event_attendance").upsert(
    {
      event_id: eventId,
      profile_id: profileId,
      attended,
      marked_by: admin.id,
      marked_at: new Date().toISOString(),
    },
    { onConflict: "event_id,profile_id" },
  );
  if (error) return { ok: false, message: error.message };
  revalidateEvents();
  return { ok: true, message: attended ? "Marked attended." : "Attendance cleared." };
}

export async function suggestEventHours(formData: FormData): Promise<ActionResult> {
  await requireAdminProfile();
  const eventId = String(formData.get("eventId") || "");
  const hours = Number(formData.get("hours") || 0);
  if (!eventId || !hours) return { ok: false, message: "Provide event and hours." };
  const supabase = await createClient();
  const { error } = await supabase.from("events").update({ hours_suggest: hours }).eq("id", eventId);
  if (error) return { ok: false, message: error.message };
  revalidateEvents();
  return { ok: true, message: "Suggested hours updated." };
}
