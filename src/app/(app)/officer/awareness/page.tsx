import Link from "next/link";
import { openAwarenessCycle, reviewAwarenessReport } from "@/actions/awareness";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusChip, type StatusTone } from "@/components/ui/status-chip";
import { Textarea } from "@/components/ui/textarea";
import { isLate } from "@/lib/awareness-state";
import { safeRows } from "@/lib/ops";
import { requireOfficerProfile } from "@/lib/officer";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import type { AwarenessCycle, AwarenessReport } from "@/lib/types";

export const metadata = { title: "Awareness Month - Officer console" };

type Props = { searchParams: Promise<{ cycle?: string }> };
type CommitteeName = { id: string; name: string };

const statusTone: Record<string, { label: string; tone: StatusTone }> = {
  missing: { label: "Not started", tone: "neutral" },
  draft: { label: "Draft", tone: "warn" },
  submitted: { label: "Awaiting review", tone: "brand" },
  returned: { label: "Returned", tone: "warn" },
  accepted: { label: "Accepted", tone: "pos" },
};

export default async function OfficerAwarenessPage({ searchParams }: Props) {
  await requireOfficerProfile();
  const { cycle: cycleParam } = await searchParams;
  const supabase = await createClient();

  const cycles = await safeRows<AwarenessCycle>(() =>
    supabase.from("awareness_cycles").select("*").order("created_at", { ascending: false }),
  );
  const current = cycles.find((c) => c.id === cycleParam) ?? cycles[0];

  const [reports, committees] = current
    ? await Promise.all([
        safeRows<AwarenessReport>(() => supabase.from("awareness_reports").select("*").eq("cycle_id", current.id)),
        safeRows<CommitteeName>(() => supabase.from("committees").select("id, name").order("name")),
      ])
    : [[] as AwarenessReport[], [] as CommitteeName[]];
  const reportByCommittee = new Map(reports.map((r) => [r.committee_id, r]));
  const rows = committees.length
    ? committees
    : reports.map((r) => ({ id: r.committee_id, name: r.committee_id }));

  return (
    <>
      <div>
        <h1 className="heading-3 text-ink-900">Awareness Month</h1>
        <p className="body-small mt-1 max-w-2xl text-ink-600">
          Open a cycle, watch which committees have submitted, return reports with a note, and accept
          the final pack.
        </p>
      </div>

      <section className="workspace-card max-w-2xl p-5">
        <h2 className="text-base font-semibold text-ink-900">Open a new cycle</h2>
        <ActionForm action={openAwarenessCycle} className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <Label htmlFor="title">Title</Label>
            <Input id="title" name="title" required placeholder="Awareness Month - Spring 2027" />
          </div>
          <div>
            <Label htmlFor="startsOn">Starts</Label>
            <Input id="startsOn" name="startsOn" type="date" required />
          </div>
          <div>
            <Label htmlFor="endsOn">Ends</Label>
            <Input id="endsOn" name="endsOn" type="date" required />
          </div>
          <div>
            <Label htmlFor="deadline">Report deadline</Label>
            <Input id="deadline" name="deadline" type="datetime-local" required />
          </div>
          <div className="sm:col-span-3">
            <FormSubmitButton pendingLabel="Opening...">Open cycle</FormSubmitButton>
          </div>
        </ActionForm>
      </section>

      {!current ? (
        <EmptyState
          title="No cycles yet"
          description="Open the first Awareness Month cycle above. If saving fails, the platform migration may not be applied yet."
        />
      ) : (
        <section className="space-y-4">
          {cycles.length > 1 ? (
            <div className="flex flex-wrap gap-2">
              {cycles.map((c) => (
                <Link
                  key={c.id}
                  href={`/officer/awareness?cycle=${c.id}`}
                  className={cn(
                    "rounded-full border px-3 py-1 text-sm",
                    c.id === current.id
                      ? "border-[color:var(--brand)] bg-[color:var(--brand-tint,#eef4ff)] text-ink-900"
                      : "border-ink-200 text-ink-600",
                  )}
                >
                  {c.title}
                </Link>
              ))}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-semibold text-ink-900">{current.title}</h2>
            {current.deadline && isLate(current.deadline) ? (
              <StatusChip label="Deadline passed" tone="warn" />
            ) : (
              <StatusChip label="Open" tone="pos" />
            )}
          </div>
          <p className="text-sm text-ink-600">
            {current.starts_on} to {current.ends_on}
            {current.deadline ? ` · deadline ${new Date(current.deadline).toLocaleString()}` : ""}
          </p>

          <div className="workspace-card divide-y divide-[color:var(--line,#e5e7eb)]">
            {rows.length === 0 ? (
              <p className="p-5 text-sm text-ink-600">No committees to collect from yet.</p>
            ) : (
              rows.map((committee) => {
                const report = reportByCommittee.get(committee.id);
                const key = report?.status ?? "missing";
                const chip = statusTone[key];
                const reach = (report?.reach as { people?: number } | undefined)?.people;
                return (
                  <div key={committee.id} className="space-y-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-ink-900">{committee.name}</p>
                        <p className="text-xs text-ink-600">
                          {report?.submitted_at ? `Submitted ${new Date(report.submitted_at).toLocaleString()}` : "Nothing submitted"}
                          {reach != null ? ` · reach ${reach}` : ""}
                        </p>
                      </div>
                      <StatusChip label={chip.label} tone={chip.tone} />
                    </div>
                    {report?.status === "submitted" ? (
                      <ActionForm action={reviewAwarenessReport} className="space-y-2">
                        <input type="hidden" name="reportId" value={report.id} />
                        <Textarea
                          name="note"
                          rows={2}
                          placeholder="Note for the committee (required when returning)"
                          aria-label={`Review note for ${committee.name}`}
                        />
                        <div className="flex gap-2">
                          <Button type="submit" name="decision" value="accept" size="sm">
                            Accept
                          </Button>
                          <Button type="submit" name="decision" value="return" size="sm" variant="outline">
                            Return with note
                          </Button>
                        </div>
                      </ActionForm>
                    ) : report?.officer_notes ? (
                      <p className="text-sm text-ink-600">Note: {report.officer_notes}</p>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}
    </>
  );
}
