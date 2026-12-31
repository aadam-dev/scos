import { NextResponse } from "next/server";
import { chaseDue, chaseWho, daytime, type ChaseStage } from "@/lib/meetings/chase";
import { signOffCandidates } from "@/lib/meetings/resolutions";
import { formatMeetingTime } from "@/lib/meetings/time";
import { deliverAfter, notifyAll, type NotifyEvent } from "@/lib/notify";
import { cronAuthorized } from "@/lib/security/compare";
import { createAdminClient } from "@/lib/supabase/admin";

type Chase = {
  meeting_id: string; committee_id: string; title: string; timezone: string; stage: ChaseStage; since: string; scheduled_at: string;
  chair_id: string | null; secretary_id: string | null; prepared_by: string | null; last_at: string | null; times: number | null;
};
type Person = { id: string; committee_id: string; role: string | null; position: string | null };
/** Three hours after it should have ended, a meeting people checked in to is closed for them. */
const FORGOTTEN = 3 * 3_600_000;

/**
 * Every 15 minutes. When a meeting starts, its organisers are told to open check-in. When it is over, SCOS asks
 * whether it took place, then for its minutes, then for the sign-off: less often each time, but until it is done
 * or somebody has said why the meeting didn't happen.
 */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET && !process.env.SCOS_CRON_SECRET) return NextResponse.json({ message: "Set CRON_SECRET to run reminders." }, { status: 503 });
  if (!cronAuthorized(request)) return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  const db = createAdminClient();
  const now = new Date();
  const at = (ms: number) => new Date(now.getTime() + ms).toISOString();

  const [starting, chased] = await Promise.all([
    db.from("meetings").select("id, committee_id, title, chair_id, secretary_id").eq("status", "scheduled").gte("scheduled_at", at(-40 * 60_000)).lte("scheduled_at", at(10 * 60_000)),
    db.rpc("meetings_to_chase"),
  ]);
  if (starting.error || chased.error) {
    console.error("[meeting prompts]", starting.error?.message ?? chased.error?.message);
    return NextResponse.json({ message: "Meetings unavailable." }, { status: 500 });
  }
  let waiting = (chased.data ?? []) as Chase[];

  // Forgotten check-ins: people came, so it was held. The register and minutes come next.
  let closed = 0;
  for (const c of waiting.filter((x) => x.stage === "confirm" && now.getTime() - Date.parse(x.since) >= FORGOTTEN)) {
    const { count } = await db.from("attendance").select("id", { count: "exact", head: true }).eq("meeting_id", c.meeting_id).eq("status", "present");
    if (!count) continue;
    const { data } = await db.from("meetings").update({ closed_at: c.since }).eq("id", c.meeting_id).eq("status", "open").select("id");
    if (!data?.length) continue;
    closed += 1;
    waiting = waiting.filter((x) => x !== c);
  }

  const due = waiting.filter((c) => chaseDue(c, now) && daytime(c.timezone, now));
  const committees = [...new Set([...(starting.data ?? []), ...due].map((m) => m.committee_id))];
  const people: Person[] = [];
  for (let i = 0; i < committees.length; i += 50) {
    const { data } = await db.from("profiles").select("id, committee_id, role, position").in("committee_id", committees.slice(i, i + 50)).eq("membership_status", "active");
    people.push(...((data ?? []) as Person[]));
  }
  const active = new Set(people.map((p) => p.id));
  const of = (committee: string) => people.filter((p) => p.committee_id === committee);
  const adminsOf = (committee: string) => of(committee).filter((p) => p.role === "chair" || p.role === "secretary").map((p) => p.id);

  /** True for the one run that gets to send it. */
  const claim = async (meeting: string, stage: string, last: string | null, times: number) => {
    const { data } = last
      ? await db.from("meeting_chases").update({ last_at: now.toISOString(), times: times + 1 }).eq("meeting_id", meeting).eq("stage", stage).eq("times", times).select("meeting_id")
      : await db.from("meeting_chases").upsert({ meeting_id: meeting, stage, last_at: now.toISOString() }, { onConflict: "meeting_id,stage", ignoreDuplicates: true }).select("meeting_id");
    return Boolean(data?.length);
  };

  const events: NotifyEvent[] = [];
  for (const m of starting.data ?? []) {
    if (!(await claim(m.id, "start", null, 0))) continue;
    const own = [m.chair_id, m.secretary_id].filter((x): x is string => Boolean(x) && active.has(x as string));
    for (const memberId of own.length ? new Set(own) : adminsOf(m.committee_id)) events.push({ kind: "meeting.start", committeeId: m.committee_id, memberId, meetingId: m.id, title: m.title });
  }
  for (const c of due) {
    if (!(await claim(c.meeting_id, c.stage, c.last_at, c.times ?? 0))) continue;
    const signers = c.stage === "sign" && c.prepared_by ? signOffCandidates({ preparerId: c.prepared_by, meetingChairId: c.chair_id, people: of(c.committee_id) }) : [];
    const present = (id: string | null) => (id && active.has(id) ? id : null);
    const who = chaseWho({ ...c, chair_id: present(c.chair_id), secretary_id: present(c.secretary_id) }, adminsOf(c.committee_id), signers).filter((id) => active.has(id));
    const when = formatMeetingTime(c.scheduled_at, null, c.timezone);
    const about = { committeeId: c.committee_id, meetingId: c.meeting_id, title: c.title };
    for (const memberId of who)
      events.push(c.stage === "confirm" ? { kind: "meeting.confirm", ...about, memberId, when } : c.stage === "minutes" ? { kind: "minutes.overdue", ...about, memberId, when, started: Boolean(c.prepared_by) } : { kind: "minutes.unsigned", ...about, memberId });
  }
  await notifyAll(db, events);
  // Also sends any phone alert that has not gone out yet, such as one a push service turned away.
  deliverAfter([]);
  return NextResponse.json({ ok: true, starting: starting.data?.length ?? 0, waiting: waiting.length, closed, sent: events.length });
}
