import { NextResponse } from "next/server";
import { z } from "zod";
import { addActivityToAwareness } from "@/lib/awareness/from-activity";
import { notify } from "@/lib/notify";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/profile";

const schema = z.object({
  title: z.string().trim().min(3).max(200),
  date: z.iso.date(),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().min(10).max(5000),
  durationMinutes: z.coerce.number().int().min(1).max(1440),
  location: z.string().trim().min(2).max(300),
  participationType: z.enum(["on_ground", "virtual"]),
  owner: z.uuid().optional(),
  key: z.uuid().optional(),
  people: z.array(z.uuid()).max(200).optional(),
  awareness: z.enum(["team_activity", "individual_outreach"]).optional(),
});

/** Flushes a single offline-queued hour log. Used by the service worker sync. */
export async function POST(request: Request) {
  const profile = await getCurrentProfile();
  if (!profile?.committee_id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  // Kept on this device by someone else: it waits for them.
  if (parsed.data.owner && parsed.data.owner !== profile.id) {
    return NextResponse.json({ error: "This log belongs to someone else." }, { status: 409 });
  }

  const supabase = await createClient();
  const { data: activity, error } = await supabase
    .from("activities")
    .insert({
      ...(parsed.data.key ? { id: parsed.data.key } : {}),
      committee_id: profile.committee_id,
      title: parsed.data.title,
      date: parsed.data.date,
      category: parsed.data.category,
      description: `${parsed.data.description}\n\n[Logged offline]`,
      duration_minutes: parsed.data.durationMinutes,
      location: parsed.data.location,
      participation_type: parsed.data.participationType,
      created_by: profile.id,
      status: "pending",
      lifecycle_status: "logged",
      expected_minutes: parsed.data.durationMinutes,
    })
    .select("id")
    .single();

  // The first answer was lost on the way back: it is already in the logbook.
  if (error?.code === "23505" && parsed.data.key) {
    const { data: mine } = await supabase.from("activities").select("id").eq("id", parsed.data.key).eq("created_by", profile.id).maybeSingle();
    if (mine) return NextResponse.json({ ok: true, id: mine.id });
  }
  if (error || !activity) {
    return NextResponse.json({ error: "The log could not be saved." }, { status: 500 });
  }

  const { error: participantError } = await supabase.from("activity_participants").insert({
    activity_id: activity.id,
    member_id: profile.id,
    submitted_minutes: parsed.data.durationMinutes,
    claimed_minutes: parsed.data.durationMinutes,
    approved_minutes: 0,
  });
  if (participantError) {
    await supabase.from("activities").delete().eq("id", activity.id);
    return NextResponse.json({ error: "Could not record hours" }, { status: 500 });
  }

  // Their own log is safe. Someone who left the committee since must not lose it.
  if (parsed.data.people?.length) {
    const { error: peopleError } = await supabase.rpc("set_who_was_there", { p_type: "activity", p_source: activity.id, p_people: parsed.data.people });
    if (peopleError) console.error("[offline] who was there:", peopleError.message);
  }

  if (parsed.data.awareness) {
    await addActivityToAwareness({ supabase, profile: { id: profile.id, committee_id: profile.committee_id }, activity: { ...parsed.data, id: activity.id }, kind: parsed.data.awareness, photo: null });
  }

  await notify(supabase, { kind: "log.recorded", committeeId: profile.committee_id, memberName: profile.full_name, title: parsed.data.title, activityId: activity.id, hasEvidence: false });
  return NextResponse.json({ ok: true, id: activity.id });
}
