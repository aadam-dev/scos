"use server";

import { notify } from "@/lib/notify";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseAgendaLines } from "@/lib/meeting-minutes";
import { mergeAgendaFromPlanningAndText, parsePlanningItemIds } from "@/lib/planning-sync";
import { requireAdminProfile, requireProfile } from "@/lib/profile";
import { hashMeetingCode, meetingCodeMatches } from "@/lib/security/compare";

const meetingSchema = z.object({
  title: z.string().min(3),
  scheduledAt: z.string().min(1),
  location: z.string().min(2),
  attendanceMode: z.enum(["button", "code"]),
  sessionMinutes: z.coerce.number().min(5).max(180),
});

export async function openMeetingSession(formData: FormData) {
  const parsed = meetingSchema.safeParse({
    title: formData.get("title"),
    scheduledAt: formData.get("scheduledAt"),
    location: formData.get("location"),
    attendanceMode: formData.get("attendanceMode"),
    sessionMinutes: formData.get("sessionMinutes"),
  });

  if (!parsed.success) return redirect("/admin/meetings?message=Check meeting details.");

  const code = String(formData.get("sessionCode") || "");
  const agendaText = String(formData.get("agenda") || "");
  const planningItemIds = parsePlanningItemIds(formData);
  const supabase = await createClient();
  const profile = await requireAdminProfile();

  let planningTitles: string[] = [];
  if (planningItemIds.length) {
    const { data: planningItems } = await supabase
      .from("planning_items")
      .select("id, title")
      .in("id", planningItemIds)
      .eq("committee_id", profile.committee_id);

    planningTitles = (planningItems ?? []).map((item) => item.title);

    await supabase
      .from("planning_items")
      .update({ status: "scheduled" })
      .in("id", planningItemIds)
      .eq("committee_id", profile.committee_id);
  }

  const agendaItems =
    planningTitles.length > 0
      ? mergeAgendaFromPlanningAndText(planningTitles, agendaText)
      : parseAgendaLines(agendaText);

  if (parsed.data.attendanceMode === "code" && code.trim().length < 4) {
    return redirect("/admin/meetings?message=Use a session code of at least 4 characters.");
  }

  const meetingId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + parsed.data.sessionMinutes * 60 * 1000).toISOString();
  const codeHash =
    parsed.data.attendanceMode === "code" && code ? hashMeetingCode(meetingId, code) : null;

  const { data, error } = await supabase
    .from("meetings")
    .insert({
      id: meetingId,
      committee_id: profile.committee_id,
      title: parsed.data.title,
      scheduled_at: parsed.data.scheduledAt,
      location: parsed.data.location,
      attendance_mode: parsed.data.attendanceMode,
      session_code_hash: codeHash,
      opened_at: new Date().toISOString(),
      session_expires_at: expiresAt,
      agenda_items: agendaItems,
      linked_planning_item_ids: planningItemIds,
      created_by: profile.id,
    })
    .select("id")
    .single();

  if (error || !data) return redirect("/admin/meetings?message=Could not open session.");
  await notify(supabase, {
    kind: "meeting.checkin_open",
    committeeId: profile.committee_id,
    meetingId: data.id,
    title: parsed.data.title,
  });
  revalidatePath("/meetings");
  return redirect("/admin/meetings?message=Meeting session opened.");
}

export async function markPresent(formData: FormData) {
  const meetingId = String(formData.get("meetingId") || "");
  const sessionCode = String(formData.get("sessionCode") || "");
  const markedVia = String(formData.get("markedVia") || "button");

  if (!meetingId) return redirect("/meetings/live?message=Choose an active meeting.");

  const supabase = await createClient();
  const profile = await requireProfile();

  const { data: meeting } = await supabase
    .from("meetings")
    .select("attendance_mode, session_code_hash, session_expires_at, closed_at")
    .eq("id", meetingId)
    .single();

  if (!meeting || meeting.closed_at) return redirect("/meetings/live?message=Session is closed.");
  if (meeting.session_expires_at && new Date(meeting.session_expires_at).getTime() < Date.now()) {
    return redirect("/meetings/live?message=Session expired.");
  }

  if (meeting.attendance_mode === "code") {
    // Five tries per member per meeting every ten minutes (gap G-03).
    const { data: allowed } = await supabase.rpc("hit_rate_limit", {
      bucket: `checkin:${meetingId}:${profile.id}`,
      max_hits: 5,
      window_seconds: 600,
    });
    if (allowed === false) {
      return redirect("/meetings/live?message=Too many tries. Wait a few minutes and ask the chair for the code.");
    }
    if (!meetingCodeMatches(meetingId, sessionCode, meeting.session_code_hash)) {
      return redirect("/meetings/live?message=Invalid session code.");
    }
  }

  const { error } = await supabase.from("attendance").insert({
      meeting_id: meetingId,
      member_id: profile.id,
      status: "present",
      marked_via: markedVia === "code" ? "code" : "button",
      marked_at: new Date().toISOString(),
    });

  if (error) return redirect("/meetings/live?message=Attendance already recorded or unavailable.");
  revalidatePath("/");
  return redirect("/meetings/live?message=Attendance marked.");
}

export async function closeMeetingSession(formData: FormData) {
  const meetingId = String(formData.get("meetingId") || "");
  if (!meetingId) return redirect("/admin/meetings?message=Missing meeting.");

  const supabase = await createClient();
  const profile = await requireAdminProfile();
  const { data: closed } = await supabase
    .from("meetings")
    .update({ closed_at: new Date().toISOString() })
    .eq("id", meetingId)
    .eq("committee_id", profile.committee_id)
    .select("id");
  if (!closed?.length) return redirect("/admin/meetings?message=That meeting isn't in your committee.");

  revalidatePath("/meetings");
  revalidatePath("/admin/meetings");
  return redirect("/admin/meetings?message=Meeting closed.");
}

export async function updateAttendanceStatus(formData: FormData) {
  const meetingId = String(formData.get("meetingId") || "");
  const memberId = String(formData.get("memberId") || "");
  const status = String(formData.get("status") || "");

  if (!meetingId || !memberId || !["present", "absent", "excused"].includes(status)) {
    return redirect("/admin/attendance?message=Missing attendance data.");
  }

  const supabase = await createClient();
  const profile = await requireAdminProfile();
  const { data: owned } = await supabase
    .from("meetings")
    .select("id")
    .eq("id", meetingId)
    .eq("committee_id", profile.committee_id)
    .maybeSingle();
  if (!owned) return redirect("/admin/attendance?message=That meeting isn't in your committee.");

  const { error } = await supabase.from("attendance").upsert(
    {
      meeting_id: meetingId,
      member_id: memberId,
      status,
      marked_via: "button",
      marked_at: new Date().toISOString(),
    },
    { onConflict: "meeting_id,member_id" },
  );
  if (error) return redirect("/admin/attendance?message=Could not update attendance.");

  revalidatePath("/admin/attendance");
  return redirect("/admin/attendance?message=Attendance updated.");
}
