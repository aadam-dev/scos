import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { RSVP_LABEL, type Rsvp } from "@/lib/meetings/lifecycle";
import { REGISTER_LABEL, registerPeople, SOURCE_LABEL, toCsv, type RegisterStatus } from "@/lib/meetings/register";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(_request: Request, ctx: RouteContext<"/api/meetings/[id]/attendance">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ message: "Not found" }, { status: 404 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ message: "Sign in first." }, { status: 401 });

  const [{ data: manage }, { data: review }] = await Promise.all([
    supabase.rpc("can_manage_meeting", { p_meeting: id }),
    supabase.rpc("can_review_minutes", { p_meeting: id }),
  ]);
  if (!manage && !review) return NextResponse.json({ message: "Not found" }, { status: 404 });

  const [{ data: meeting }, { data: dir }, { data: parts }, { data: att }] = await Promise.all([
    supabase.from("meetings").select("title, scheduled_at, timezone, visibility, committee_id").eq("id", id).single(),
    supabase.rpc("committee_directory"),
    supabase.from("meeting_participants").select("profile_id, rsvp").eq("meeting_id", id),
    supabase.from("attendance").select("member_id, status, source, marked_at, correction_reason, corrected_at").eq("meeting_id", id),
  ]);
  if (!meeting) return NextResponse.json({ message: "Not found" }, { status: 404 });

  const people = (dir ?? []) as { id: string; full_name: string; joined_date: string | null }[];
  const rsvp = new Map((parts ?? []).map((p) => [p.profile_id, p.rsvp as Rsvp]));
  const rec = new Map((att ?? []).map((r) => [r.member_id, r]));
  const expected = registerPeople(people, parts ?? [], meeting.visibility, meeting.scheduled_at);
  const list = [...expected, ...people.filter((p) => rec.has(p.id) && !expected.some((e) => e.id === p.id))];
  const fmt = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleString("en-GB", { timeZone: meeting.timezone, dateStyle: "short", timeStyle: "short" }) : "";
  const csv = toCsv([
    ["Member", "Answer beforehand", "Attendance", "How recorded", "Recorded at", "Corrected at", "Reason for correction"],
    ...list
      .sort((a, b) => a.full_name.localeCompare(b.full_name))
      .map((p) => {
        const r = rec.get(p.id);
        const answer = rsvp.get(p.id);
        return [
          p.full_name,
          answer ? RSVP_LABEL[answer] : "Not invited",
          REGISTER_LABEL[(r?.status as RegisterStatus) ?? "none"],
          r ? (SOURCE_LABEL[r.source] ?? r.source) : "",
          fmt(r?.marked_at),
          fmt(r?.corrected_at),
          r?.correction_reason ?? "",
        ];
      }),
  ]);
  await recordAudit({ actorId: auth.user.id, action: "export.meeting_attendance", entityType: "meeting", entityId: id, committeeId: meeting.committee_id });
  const name = `attendance-${meeting.scheduled_at.slice(0, 10)}-${meeting.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase().slice(0, 40)}.csv`;
  return new NextResponse(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
