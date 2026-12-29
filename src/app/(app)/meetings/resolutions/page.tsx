import Link from "@/components/workspace/link";
import { EmptyState, PageHeader, Section, StatusChip } from "@/components/workspace";
import { Input } from "@/components/ui/input";
import { resolutionLabel } from "@/lib/meetings/resolutions";
import { formatMeetingTime } from "@/lib/meetings/time";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Decisions - SCOS" };

const TASK_TONE: Record<string, "pos" | "neg" | "warn" | "brand" | "neutral"> = {
  idea: "neutral",
  planned: "brand",
  scheduled: "brand",
  active: "warn",
  completed: "pos",
  archived: "neutral",
};
const TASK_LABEL: Record<string, string> = {
  idea: "Idea",
  planned: "Planned",
  scheduled: "Scheduled",
  active: "In progress",
  completed: "Done",
  archived: "Archived",
};

type Resolution = {
  id: string;
  meeting_id: string;
  agenda_order: number;
  seq: number;
  text: string;
  meetings: { title: string; scheduled_at: string; ends_at: string | null; timezone: string } | null;
};

export default async function DecisionsPage({ searchParams }: PageProps<"/meetings/resolutions">) {
  await requireProfile();
  const { q } = (await searchParams) as { q?: string };
  const term = (q ?? "").trim().slice(0, 80);
  const supabase = await createClient();
  let query = supabase
    .from("meeting_resolutions")
    .select("id, meeting_id, agenda_order, seq, text, meetings(title, scheduled_at, ends_at, timezone)")
    .order("created_at", { ascending: false })
    .limit(300);
  if (term) query = query.ilike("text", `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  const { data } = await query;
  const resolutions = (data ?? []) as unknown as Resolution[];
  const { data: tasks } = resolutions.length
    ? await supabase.from("planning_items").select("id, title, status, resolution_id, target_date").in("resolution_id", resolutions.map((r) => r.id))
    : { data: [] };
  const byResolution = new Map<string, { id: string; title: string; status: string; target_date: string | null }[]>();
  for (const t of tasks ?? []) byResolution.set(t.resolution_id!, [...(byResolution.get(t.resolution_id!) ?? []), t]);

  const meetings = [...new Map(resolutions.map((r) => [r.meeting_id, r.meetings])).entries()];
  const open = (tasks ?? []).filter((t) => t.status !== "completed" && t.status !== "archived").length;

  return (
    <>
      <PageHeader
        title="Decisions"
        description="Every resolution from signed-off minutes, with the tasks that carry it out."
        meta={resolutions.length ? `${resolutions.length} decision${resolutions.length === 1 ? "" : "s"} · ${open} follow-up task${open === 1 ? "" : "s"} still open` : undefined}
      />
      <form className="mt-4 max-w-md" role="search">
        <Input name="q" defaultValue={term} placeholder="Search decisions" aria-label="Search decisions" />
      </form>
      {!resolutions.length ? (
        <Section>
          <EmptyState title={term ? "No decisions match that search" : "No decisions yet"}>
            {term ? null : "Decisions appear here when the chair signs off a meeting's minutes."}
          </EmptyState>
        </Section>
      ) : (
        meetings.map(([meetingId, m]) => (
          <Section
            key={meetingId}
            title={m?.title ?? "Meeting"}
            description={m ? formatMeetingTime(m.scheduled_at, m.ends_at, m.timezone) : undefined}
            actions={
              <Link href={`/meetings/${meetingId}`} className="text-[0.875rem] text-brand-strong hover:underline">
                Minutes
              </Link>
            }
          >
            <ol className="grid gap-2">
              {resolutions
                .filter((r) => r.meeting_id === meetingId)
                .sort((a, b) => a.agenda_order - b.agenda_order || a.seq - b.seq)
                .map((r) => (
                  <li key={r.id} className="rounded-card bg-surface p-3 shadow-card">
                    <p className="flex gap-3 text-[0.9375rem] text-ink">
                      <span className="w-8 shrink-0 font-mono text-[0.8125rem] text-ink-3">{resolutionLabel(r)}</span>
                      <span>{r.text}</span>
                    </p>
                    {byResolution.get(r.id)?.length ? (
                      <ul className="mt-2 grid gap-1 pl-11 text-[0.8125rem]">
                        {byResolution.get(r.id)!.map((t) => (
                          <li key={t.id} className="flex flex-wrap items-center gap-2">
                            <StatusChip label={TASK_LABEL[t.status] ?? t.status} tone={TASK_TONE[t.status] ?? "neutral"} />
                            <Link href="/planning" className="text-ink-2 hover:underline">
                              {t.title}
                            </Link>
                            {t.target_date ? <span className="text-ink-3">due {t.target_date}</span> : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
            </ol>
          </Section>
        ))
      )}
    </>
  );
}
