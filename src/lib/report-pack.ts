import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CycleRow } from "@/lib/awareness/load";
import { awarenessOutcomes } from "@/lib/awareness/programme";
import { standingCounts } from "@/lib/taking-part-data";
import { buildPack, commonSemester, readPeriod, type PackAwareness, type PackFigures, type Period, type ReportPack } from "@/lib/report-pack-model";

/** Awareness Months that touch the period, each with every committee's report. */
async function awarenessIn(supabase: SupabaseClient, period: Period): Promise<PackAwareness[]> {
  const { data, error } = await supabase.from("awareness_cycles").select("*").lte("starts_on", period.to).gte("ends_on", period.from).order("starts_on");
  if (error) throw new Error(`awareness_cycles: ${error.message}`);
  return Promise.all(
    ((data ?? []) as CycleRow[]).map(async (cycle) => ({
      title: cycle.title,
      deadline: cycle.deadline,
      rows: (await awarenessOutcomes(supabase, cycle)).map(({ row, stage, late, model }) => ({
        committeeId: row.committee_id,
        committee: row.committee_name,
        stage: stage.label,
        stageKey: stage.key,
        late,
        submittedAt: row.submitted_at,
        activities: model ? model.figures.teamActivities + model.figures.individualOutreach + model.figures.promoPosts : null,
        reach: model?.figures.estimatedReach ?? null,
        people: model?.figures.membersInvolved ?? null,
      })),
    })),
  );
}

/**
 * The report pack for the period in the address, or the current semester.
 * Throws when a figure cannot be read: a report with silent zeros is worse than none.
 */
export async function loadPack(supabase: SupabaseClient, params: Record<string, string | string[] | undefined>): Promise<{ pack: ReportPack; semester: Period; problem: string | null }> {
  const today = new Date().toISOString().slice(0, 10); // Accra keeps UTC.
  const { data: terms, error: termError } = await supabase.from("committees").select("semester_start, semester_end, is_active, is_sandbox");
  if (termError) throw new Error(`committees: ${termError.message}`);
  const rows = (terms ?? []) as { semester_start: string; semester_end: string; is_active: boolean; is_sandbox: boolean }[];
  const practice = rows.filter((row) => row.is_sandbox);
  const semester = commonSemester(practice.length ? practice : rows.filter((row) => row.is_active && !row.is_sandbox), today);
  const { problem, ...period } = readPeriod(params, semester);

  const [{ data, error }, awareness, parts] = await Promise.all([supabase.rpc("programme_report", { p_from: period.from, p_to: period.to }), awarenessIn(supabase, period), standingCounts()]);
  if (error || !data) throw new Error(`programme_report: ${error?.message ?? "no figures"}`);
  return { pack: buildPack({ figures: data as PackFigures, awareness, period, today, parts }), semester, problem };
}
