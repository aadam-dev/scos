"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { COMMITTEE_SEEDS } from "@/content/committees-seed";
import { PointsMap, type MapPoint } from "./points-map";
import { WorldMapFallback } from "./world-map-fallback";

export type CommitteeMapItem = {
  slug: string;
  name: string;
  city: string;
  country_code: string;
  lat: number;
  lon: number;
  chair_name?: string;
  is_placeholder?: boolean;
};

export function CommitteesMap({
  committees,
  className = "relative h-[420px] w-full overflow-hidden rounded-[22px] border border-border",
}: {
  committees?: CommitteeMapItem[];
  className?: string;
}) {
  const router = useRouter();
  const [fallback, setFallback] = useState(false);
  const list = committees?.length ? committees : COMMITTEE_SEEDS;

  const points: MapPoint[] = useMemo(() => {
      // Brothers and Sisters committees meet in the same city. Side by side, each can be opened.
      const at = new Map<string, number>();
      return list.map((c) => {
        const spot = `${c.lat},${c.lon}`;
        const nth = at.get(spot) ?? 0;
        at.set(spot, nth + 1);
        return {
        id: c.slug,
        lat: c.lat,
        lon: c.lon + nth * 0.35,
        color: c.country_code === "PS" ? "var(--brass, #c9a227)" : "var(--brand, #1f6fd4)",
        approximate: Boolean(c.is_placeholder),
        keep: c.country_code === "PS",
        label: `${c.name} · ${c.city}`,
        };
      });
    }, [list]);

  const byId = useMemo(() => new Map(list.map((c) => [c.slug, c])), [list]);

  if (fallback) {
    return (
      <div className={className}>
        <WorldMapFallback
          points={points}
          onOpen={(id) => router.push(`/committees/${id}`)}
          label="Student Committees map"
        />
      </div>
    );
  }

  return (
    <div className={className}>
      <PointsMap
        points={points}
        label="Student Committees around the world"
        onFail={() => setFallback(true)}
        onOpen={(id) => router.push(`/committees/${id}`)}
        card={(ids) => (
          <div className="space-y-2">
            {ids.slice(0, 4).map((id) => {
              const c = byId.get(id);
              if (!c) return null;
              return (
                <div key={id}>
                  <p className="font-medium text-foreground">{c.name}</p>
                  <p className="text-muted-foreground">
                    {c.city}, {c.country_code}
                    {c.chair_name && c.chair_name !== "TBD" ? ` · ${c.chair_name}` : ""}
                    {c.is_placeholder ? " · approximate" : ""}
                  </p>
                </div>
              );
            })}
            {ids.length > 4 ? (
              <p className="text-muted-foreground">+{ids.length - 4} more</p>
            ) : null}
          </div>
        )}
      />
    </div>
  );
}
