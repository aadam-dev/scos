"use server";

import { notify } from "@/lib/notify";
import { revalidatePath } from "next/cache";
import { z } from "zod";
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
  publish: z.boolean().optional(),
});

function revalidateEvents() {
  revalidatePath("/events");
  revalidatePath("/my-events");
  revalidatePath("/admin/events");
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
    hoursSuggest: formData.get("hoursSuggest") || formData.get("hoursCreditMinutes") || undefined,
    publish: formData.get("publish") === "on" || formData.get("publish") === "true",
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues.some((i) => i.path[0] === "joinUrl") ? "The joining link must be a full address starting with https://." : "Check the event form and try again." };

  const supabase = await createClient();
  const { error } = await supabase.from("events").insert({
    committee_id: profile.committee_id,
    title: parsed.data.title,
    summary: parsed.data.summary,
    event_type: parsed.data.eventType,
    status: parsed.data.publish ? "scheduled" : "draft",
    published: Boolean(parsed.data.publish),
    starts_at: new Date(parsed.data.startsAt).toISOString(),
    ends_at: parsed.data.endsAt ? new Date(parsed.data.endsAt).toISOString() : null,
    timezone: parsed.data.timezone,
    location: parsed.data.location || null,
    join_url: parsed.data.joinUrl || null,
    hours_suggest: parsed.data.hoursSuggest ?? null,
    created_by: profile.id,
  });
  if (error) {
    return {
      ok: false,
      message: /relation|does not exist/i.test(error.message)
        ? "Events table not applied yet. Run the global platform migration."
        : error.message,
    };
  }
  revalidateEvents();
  return { ok: true, message: "Event saved." };
}

export async function publishEvent(formData: FormData): Promise<ActionResult> {
  const profile = await requireAdminProfile();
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
  if (error) return { ok: false, message: error.message };
  if (event && intent !== "unpublish") {
    const committeeId: string | null = event.committee_id ?? (profile.platform_role === "officer" ? null : profile.committee_id);
    await notify(
      supabase,
      intent === "cancel"
        ? { kind: "event.cancelled", committeeId, eventId: event.id, title: event.title }
        : {
            kind: "event.published",
            committeeId,
            eventId: event.id,
            title: event.title,
            when: event.starts_at
              ? new Date(event.starts_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Accra" })
              : "Date to be confirmed",
          },
    );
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

export async function rsvpToEvent(
  eventId: string,
  status: "going" | "interested" | "cancelled" = "going"
): Promise<ActionResult> {
  const fd = new FormData();
  fd.set("eventId", eventId);
  fd.set("status", status);
  return rsvpEvent(fd);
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
