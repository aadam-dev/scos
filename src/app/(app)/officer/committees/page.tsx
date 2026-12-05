import Link from "next/link";
import { listCommitteeHealth } from "@/actions/officer";
import { CommitteesMap } from "@/components/map/committees-map";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusChip } from "@/components/ui/status-chip";
import { getCommitteeMapItems } from "@/lib/committee-map";

export const metadata = { title: "Committees - Officer console" };

const healthTone = { healthy: "pos", quiet: "warn", dormant: "neg" } as const;
const healthLabel = { healthy: "Active", quiet: "Quiet 30+ days", dormant: "No activity yet" } as const;

export default async function OfficerCommitteesPage() {
  const [mapItems, health] = await Promise.all([getCommitteeMapItems(), listCommitteeHealth()]);

  return (
    <>
      <div>
        <h1 className="heading-3 text-ink-900">Committees</h1>
        <p className="body-small mt-1 text-ink-600">
          Every Student Committee, on the map and in a list. Placeholders are marked until a real chair
          is confirmed.
        </p>
      </div>

      <CommitteesMap
        committees={mapItems}
        className="relative h-[460px] w-full overflow-hidden rounded-[22px] border border-border"
      />

      {health.length === 0 ? (
        <EmptyState
          title="No committee records available"
          description="Showing seeded map locations only. Committee rows will list here once they are readable to your role."
        />
      ) : (
        <div className="workspace-card divide-y divide-[color:var(--line,#e5e7eb)]">
          {health.map((committee) => (
            <div key={committee.committeeId} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                {committee.slug ? (
                  <Link href={`/committees/${committee.slug}`} className="font-medium text-ink-900 underline-offset-2 hover:underline">
                    {committee.name}
                  </Link>
                ) : (
                  <p className="font-medium text-ink-900">{committee.name}</p>
                )}
                <p className="text-sm text-ink-600">
                  {committee.activeMembers} active · {committee.openReports} open report
                  {committee.openReports === 1 ? "" : "s"}
                </p>
              </div>
              <StatusChip label={healthLabel[committee.status]} tone={healthTone[committee.status]} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
