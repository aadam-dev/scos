import Link from "next/link";
import { inviteOfficer, listCommitteeHealth } from "@/actions/officer";
import { CommitteesMap } from "@/components/map/committees-map";
import { ActionForm } from "@/components/ui/action-form";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusChip } from "@/components/ui/status-chip";
import { getCommitteeMapItems } from "@/lib/committee-map";
import { requireOfficerProfile } from "@/lib/officer";
import { cn } from "@/lib/utils";

export const metadata = { title: "Officer console - SCOS" };

const healthTone = { healthy: "pos", quiet: "warn", dormant: "neg" } as const;
const healthLabel = { healthy: "Active", quiet: "Quiet 30+ days", dormant: "No activity yet" } as const;

export default async function OfficerConsolePage() {
  const officer = await requireOfficerProfile();
  const [mapItems, health] = await Promise.all([getCommitteeMapItems(), listCommitteeHealth()]);
  const awaiting = health.reduce((sum, c) => sum + c.openReports, 0);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-[color:var(--brand)]">
            SC officer
          </p>
          <h1 className="heading-3 mt-1 text-ink-900">Officer console</h1>
          <p className="body-small mt-1 max-w-2xl text-ink-600">
            See every Student Committee, open Awareness Month cycles, and review submissions without
            chasing email attachments.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/officer/awareness" className={cn(buttonVariants())}>
            Awareness Month
          </Link>
          <Link href="/officer/committees" className={cn(buttonVariants({ variant: "outline" }))}>
            Committees
          </Link>
        </div>
      </div>

      {officer.platform_role !== "officer" ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          You are signed in as a committee chair. Cross-committee data and review actions require the
          platform officer role and are enforced by the database.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="workspace-card p-4">
          <p className="text-sm text-ink-600">Committees on the map</p>
          <p className="tabular mt-2 text-3xl font-light">{mapItems.length}</p>
        </div>
        <div className="workspace-card p-4">
          <p className="text-sm text-ink-600">Reports in progress</p>
          <p className="tabular mt-2 text-3xl font-light">{awaiting}</p>
          <Link href="/officer/awareness" className="mt-1 inline-block text-sm text-[color:var(--brand)] underline">
            Review
          </Link>
        </div>
        <div className="workspace-card p-4">
          <p className="text-sm text-ink-600">Committees tracked</p>
          <p className="tabular mt-2 text-3xl font-light">{health.length}</p>
        </div>
      </div>

      <CommitteesMap
        committees={mapItems}
        className="relative h-[380px] w-full overflow-hidden rounded-[22px] border border-border"
      />

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink-900">Committee health</h2>
        {health.length === 0 ? (
          <EmptyState
            title="No committee data yet"
            description="Health cards appear once committees, members and activities are readable to your role."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {health.map((committee) => (
              <div key={committee.committeeId} className="workspace-card space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-ink-900">{committee.name}</p>
                  <StatusChip label={healthLabel[committee.status]} tone={healthTone[committee.status]} />
                </div>
                <p className="text-sm text-ink-600">
                  {committee.activeMembers} active member{committee.activeMembers === 1 ? "" : "s"}
                  {committee.lastActivityOn ? ` · last activity ${committee.lastActivityOn}` : ""}
                </p>
                {committee.openReports ? (
                  <Link href="/officer/awareness" className="text-sm text-[color:var(--brand)] underline">
                    {committee.openReports} report{committee.openReports === 1 ? "" : "s"} to review
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="workspace-card max-w-xl p-5">
        <h2 className="text-base font-semibold text-ink-900">Invite an officer</h2>
        <p className="mt-1 text-sm text-ink-600">
          Records an open invite. Email delivery and role grant are not wired up yet.
        </p>
        <ActionForm action={inviteOfficer} className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <Label htmlFor="officer-email">Email</Label>
            <Input id="officer-email" name="email" type="email" required />
          </div>
          <FormSubmitButton pendingLabel="Saving...">Record invite</FormSubmitButton>
        </ActionForm>
      </section>
    </>
  );
}
