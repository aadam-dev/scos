import { saveAwarenessReport } from "@/actions/awareness";
import { ActionForm } from "@/components/ui/action-form";
import { EmptyState } from "@/components/ui/empty-state";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusChip } from "@/components/ui/status-chip";
import { Textarea } from "@/components/ui/textarea";
import { safeRows } from "@/lib/ops";
import { requireAdminProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import type { AwarenessCycle, AwarenessReport } from "@/lib/types";

export const metadata = { title: "Awareness report - SCOS" };

type ActivityItem = { title?: string; hours?: number | null };

export default async function AdminAwarenessPage() {
  const profile = await requireAdminProfile();
  const supabase = await createClient();

  const [cycle] = await safeRows<AwarenessCycle>(() =>
    supabase.from("awareness_cycles").select("*").order("created_at", { ascending: false }).limit(1),
  );
  const [report] = cycle
    ? await safeRows<AwarenessReport>(() =>
        supabase
          .from("awareness_reports")
          .select("*")
          .eq("cycle_id", cycle.id)
          .eq("committee_id", profile.committee_id)
          .limit(1),
      )
    : [];

  const locked = report?.status === "submitted" || report?.status === "accepted";
  const activitiesText = ((report?.activities ?? []) as ActivityItem[])
    .map((a) => `${a.title ?? ""}${a.hours != null ? ` | ${a.hours}` : ""}`)
    .join("\n");
  const reach = (report?.reach ?? {}) as { people?: number };
  const funds = (report?.funds ?? {}) as { collected?: number; currency?: string };

  return (
    <div className="space-y-6 animate-in">
      <div>
        <h1 className="heading-3 text-ink-900">Awareness Month report</h1>
        <p className="body-small mt-1 text-ink-600">
          Your committee&apos;s report for the current cycle. Save a draft any time, then submit it for
          officer review.
        </p>
      </div>

      {!cycle ? (
        <EmptyState
          title="No open cycle"
          description="Your SC officer has not opened an Awareness Month cycle yet. You will see the form here once they do."
        />
      ) : (
        <section className="workspace-card max-w-2xl space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold text-ink-900">{cycle.title}</h2>
            {report ? (
              <StatusChip
                label={report.status}
                tone={report.status === "accepted" ? "pos" : report.status === "returned" ? "warn" : "brand"}
              />
            ) : (
              <StatusChip label="Not started" tone="neutral" />
            )}
          </div>
          <p className="text-sm text-ink-600">
            {cycle.starts_on} to {cycle.ends_on}
            {cycle.deadline ? ` · deadline ${new Date(cycle.deadline).toLocaleString()}` : ""}
          </p>
          {report?.status === "returned" && report.officer_notes ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              Returned by the officer: {report.officer_notes}
            </p>
          ) : null}

          {locked ? (
            <p className="text-sm text-ink-600">
              This report is {report?.status} and can no longer be edited.
            </p>
          ) : (
            <ActionForm action={saveAwarenessReport} className="grid gap-3">
              <input type="hidden" name="cycleId" value={cycle.id} />
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label htmlFor="reachPeople">People reached</Label>
                  <Input id="reachPeople" name="reachPeople" type="number" min={0} defaultValue={reach.people ?? ""} />
                </div>
                <div>
                  <Label htmlFor="fundsCollected">Funds collected</Label>
                  <Input
                    id="fundsCollected"
                    name="fundsCollected"
                    type="number"
                    min={0}
                    step="0.01"
                    defaultValue={funds.collected ?? ""}
                  />
                </div>
                <div>
                  <Label htmlFor="currency">Currency</Label>
                  <Input id="currency" name="currency" maxLength={3} defaultValue={funds.currency ?? "GHS"} />
                </div>
              </div>
              <div>
                <Label htmlFor="activities">Activities (one per line: title | hours)</Label>
                <Textarea
                  id="activities"
                  name="activities"
                  rows={5}
                  placeholder={"Campus booth | 4\nRadio interview | 1.5"}
                  defaultValue={activitiesText}
                />
              </div>
              <div>
                <Label htmlFor="lessons">Lessons learned</Label>
                <Textarea id="lessons" name="lessons" rows={3} defaultValue={report?.lessons ?? ""} />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="submit" defaultChecked={report?.status === "returned"} />
                Submit to the officer (leave unticked to save a draft)
              </label>
              <div>
                <FormSubmitButton pendingLabel="Saving...">Save report</FormSubmitButton>
              </div>
            </ActionForm>
          )}
        </section>
      )}
    </div>
  );
}
