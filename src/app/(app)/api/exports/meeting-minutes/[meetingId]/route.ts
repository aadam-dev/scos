import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { dayTime, plainDate } from "@/lib/dates";
import { fileSlug } from "@/lib/utils";
import { requireProfile } from "@/lib/profile";
import { buildMeetingMinutesPdf } from "@/lib/pdf/meeting-minutes-report";
import type { StructuredMinutes } from "@/lib/meeting-minutes";

type RouteParams = {
  params: Promise<{ meetingId: string }>;
};

export async function GET(_req: Request, { params }: RouteParams) {
  const { meetingId } = await params;

  try {
    await requireProfile();
  } catch {
    return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
  }

  const supabase = await createClient();

  const { data: meeting } = await supabase
    .from("meetings")
    .select("id, title, scheduled_at, location, committee_id")
    .eq("id", meetingId)
    .single();

  if (!meeting) {
    return NextResponse.json({ message: "Meeting not found." }, { status: 404 });
  }

  const { data: minutes } = await supabase
    .from("meeting_minutes")
    .select("summary, published_at, structured_minutes, attendees_present, created_by")
    .eq("meeting_id", meetingId)
    .single();

  if (!minutes?.published_at) {
    return NextResponse.json({ message: "Minutes not published." }, { status: 403 });
  }

  const [{ data: committee }, { data: secretary }] = await Promise.all([
    supabase.from("committees").select("name").eq("id", meeting.committee_id).single(),
    minutes.created_by
      ? createAdminClient().from("profiles").select("full_name").eq("id", minutes.created_by).single()
      : Promise.resolve({ data: null }),
  ]);

  // The register is the record; older minutes only kept the list of who was there.
  const structuredItems = ((minutes.structured_minutes as StructuredMinutes | null)?.agenda_items ?? []);
  const attendeeIds = (minutes.attendees_present ?? []) as string[];
  // Published minutes say who was there. Members can't look that up themselves, so SCOS does, now that it knows they may read these.
  const all = createAdminClient();
  const { data: register } = await all.from("attendance").select("member_id, status").eq("meeting_id", meetingId);
  const ids = [...new Set([...attendeeIds, ...(register ?? []).map((a) => a.member_id as string), ...structuredItems.flatMap((x) => (x.action_owner ? [x.action_owner] : []))])];
  const { data: profiles } = ids.length ? await all.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const names = new Map((profiles ?? []).map((p) => [p.id as string, p.full_name as string]));
  const named = (list: string[]) => list.flatMap((x) => names.get(x) ?? []).sort((a, b) => a.localeCompare(b));
  const marked = (status: string) => (register ?? []).filter((a) => a.status === status).map((a) => a.member_id as string);

  const structured = { agenda_items: [], ...(minutes.structured_minutes as Partial<StructuredMinutes> | null) } as StructuredMinutes;

  const pdf = await buildMeetingMinutesPdf({
    committeeName: committee?.name ?? "Student Committee",
    meetingTitle: meeting.title,
    scheduledAt: dayTime(meeting.scheduled_at),
    location: meeting.location,
    publishedAt: plainDate(minutes.published_at),
    secretaryName: secretary?.full_name ?? "Secretary",
    attendees: named(attendeeIds.length ? attendeeIds : marked("present")),
    excused: named(marked("excused")),
    absent: named(marked("absent")),
    nameOf: (x) => names.get(x) ?? null,
    summary: minutes.summary ?? "",
    structured,
  });

  const filename = `${fileSlug("scos-minutes", meeting.title)}-${meeting.scheduled_at.slice(0, 10)}.pdf`;

  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
