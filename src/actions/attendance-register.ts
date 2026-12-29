"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { guardMessage } from "@/lib/ops";
import { registerPeople } from "@/lib/meetings/register";
import type { ActionResult } from "@/lib/types";

/**
 * The attendance register. Organisers record absences and apologies and correct
 * records. The database marks these as "manual", stamps who did it, and refuses
 * a change to a recorded status without a reason (guard_attendance_record).
 */

const recordSchema = z.object({
  meetingId: z.string().uuid(),
  memberId: z.string().uuid(),
  status: z.enum(["present", "absent", "excused"]),
  reason: z.string().trim().max(300).optional(),
});

export async function recordAttendance(formData: FormData): Promise<ActionResult> {
  const parsed = recordSchema.safeParse({
    meetingId: formData.get("meetingId"),
    memberId: formData.get("memberId"),
    status: formData.get("status"),
    reason: formData.get("reason") || undefined,
  });
  if (!parsed.success) return { ok: false, message: "Choose present, absent or excused." };
  const { meetingId, memberId, status, reason } = parsed.data;
  await requireProfile();
  const supabase = await createClient();
  const { data: manage } = await supabase.rpc("can_manage_meeting", { p_meeting: meetingId });
  if (!manage) return { ok: false, message: "Only the meeting's organisers can change the register." };

  const { data: existing } = await supabase
    .from("attendance")
    .select("id, status")
    .eq("meeting_id", meetingId)
    .eq("member_id", memberId)
    .maybeSingle();
  if (existing?.status === status) return { ok: true, message: "No change." };
  if (existing && !reason) return { ok: false, message: "Give a reason for changing a recorded attendance." };

  const { error } = existing
    ? await supabase.from("attendance").update({ status, correction_reason: reason }).eq("id", existing.id)
    : await supabase.from("attendance").insert({
        meeting_id: meetingId,
        member_id: memberId,
        status,
        marked_via: "button",
        correction_reason: reason ?? null,
      });
  if (error) {
    return { ok: false, message: /reason/i.test(error.message) ? "Give a new reason for this change." : guardMessage(error, "The register didn't update. Try again.") };
  }
  revalidatePath(`/meetings/${meetingId}/attendance`);
  return { ok: true, message: existing ? "Corrected. The reason is kept with the record." : "Recorded." };
}

export async function markRestAbsent(formData: FormData): Promise<ActionResult> {
  const meetingId = z.string().uuid().safeParse(formData.get("meetingId"));
  if (!meetingId.success) return { ok: false, message: "Invalid meeting." };
  await requireProfile();
  const supabase = await createClient();
  const { data: manage } = await supabase.rpc("can_manage_meeting", { p_meeting: meetingId.data });
  if (!manage) return { ok: false, message: "Only the meeting's organisers can change the register." };

  const [{ data: dir }, { data: rows }, { data: invited }, { data: meeting }] = await Promise.all([
    supabase.rpc("committee_directory"),
    supabase.from("attendance").select("member_id").eq("meeting_id", meetingId.data),
    supabase.from("meeting_participants").select("profile_id, rsvp").eq("meeting_id", meetingId.data),
    supabase.from("meetings").select("visibility, scheduled_at").eq("id", meetingId.data).maybeSingle(),
  ]);
  const recorded = new Set((rows ?? []).map((r) => r.member_id));
  const sentApologies = new Set((invited ?? []).filter((r) => r.rsvp === "declined").map((r) => r.profile_id));
  const expected = registerPeople((dir ?? []) as { id: string; joined_date: string | null }[], invited ?? [], meeting?.visibility, meeting?.scheduled_at);
  const missing = expected.filter((p) => !recorded.has(p.id));
  if (!missing.length) return { ok: true, message: "Everyone is already recorded." };

  const { error } = await supabase.from("attendance").insert(
    missing.map((p) => ({
      meeting_id: meetingId.data,
      member_id: p.id,
      // Saying "can't come" beforehand is an apology, recorded as excused.
      status: sentApologies.has(p.id) ? "excused" : "absent",
      marked_via: "button",
    })),
  );
  if (error) return { ok: false, message: guardMessage(error, "The register didn't update. Try again.") };
  revalidatePath(`/meetings/${meetingId.data}/attendance`);
  const apologies = missing.filter((p) => sentApologies.has(p.id)).length;
  return {
    ok: true,
    message: `${missing.length - apologies} marked absent${apologies ? `, ${apologies} excused (they sent apologies)` : ""}.`,
  };
}
