import { requireOfficerProfile } from "@/lib/officer";
import { OfficerTrendCharts } from "@/components/officer/trend-charts";

export const metadata = { title: "Trends | SCOS Officer" };

export default async function OfficerTrendsPage() {
  await requireOfficerProfile();

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-[color:var(--brand)]">
          IOU SC Officer
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Trends</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Sample charts for the pitch. Swap the series for live aggregates from awareness_reports,
          approved hours and published events once staging rollups exist.
        </p>
      </header>
      <OfficerTrendCharts />
    </div>
  );
}
