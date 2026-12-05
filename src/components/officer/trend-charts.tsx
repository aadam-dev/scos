type Series = { label: string; value: number };

function BarChart({ title, series, unit }: { title: string; series: Series[]; unit?: string }) {
  const max = Math.max(...series.map((s) => s.value), 1);
  return (
    <figure className="rounded-[16px] border border-border bg-card p-4">
      <figcaption className="text-sm font-semibold text-ink">{title}</figcaption>
      <svg viewBox={`0 0 320 ${series.length * 28 + 8}`} className="mt-3 w-full" role="img" aria-label={title}>
        {series.map((s, i) => {
          const y = 8 + i * 28;
          const w = (s.value / max) * 220;
          return (
            <g key={s.label}>
              <text x="0" y={y + 12} className="fill-current" fontSize="10">
                {s.label}
              </text>
              <rect x="88" y={y} width={w} height="16" rx="4" fill="var(--brand, #1f6fd4)" opacity="0.85" />
              <text x={96 + w} y={y + 12} className="fill-current" fontSize="10">
                {s.value}
                {unit ? ` ${unit}` : ""}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** Demo aggregates until live officer rollups are wired. Values are clearly labelled as sample. */
export function OfficerTrendCharts() {
  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <BarChart
        title="Sample · Awareness submissions by week"
        series={[
          { label: "W1", value: 4 },
          { label: "W2", value: 9 },
          { label: "W3", value: 14 },
          { label: "W4", value: 22 },
        ]}
      />
      <BarChart
        title="Sample · Review outcomes"
        series={[
          { label: "Accepted", value: 18 },
          { label: "Returned", value: 5 },
          { label: "Pending", value: 3 },
        ]}
      />
      <BarChart
        title="Sample · Verified hours by region"
        series={[
          { label: "Africa", value: 4200 },
          { label: "Asia", value: 3100 },
          { label: "Europe", value: 1800 },
          { label: "Americas", value: 900 },
        ]}
        unit="h"
      />
      <BarChart
        title="Sample · Events published"
        series={[
          { label: "Jan", value: 12 },
          { label: "Feb", value: 15 },
          { label: "Mar", value: 21 },
          { label: "Apr", value: 18 },
        ]}
      />
    </div>
  );
}
