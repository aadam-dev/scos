import { NextResponse } from "next/server";
import { z } from "zod";
import { notify } from "@/lib/notify";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/profile";

const schema = z.object({
  title: z.string().min(3),
  date: z.string().min(1),
  category: z.string().min(2),
  description: z.string().min(10),
  durationMinutes: z.coerce.number().min(1),
  location: z.string().min(2),
  participationType: z.enum(["on_ground", "virtual"]),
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

  const supabase = await createClient();
  const { data: activity, error } = await supabase
    .from("activities")
    .insert({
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

  if (error || !activity) {
    return NextResponse.json({ error: error?.message ?? "Insert failed" }, { status: 500 });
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

  await notify(supabase, { kind: "log.recorded", committeeId: profile.committee_id, memberName: profile.full_name, title: parsed.data.title, activityId: activity.id, hasEvidence: false });
  return NextResponse.json({ ok: true, id: activity.id });
}
