"use client";

import { COUNTRY_LABELS, PALESTINE_POLYGONS } from "@/lib/geo/countries";
import type { MapPoint } from "./points-map";

/**
 * Drawn SVG world map used when WebGL / PMTiles are unavailable.
 * Still labels Palestine and plots every SC pin.
 */
export function WorldMapFallback({
  points,
  onOpen,
  label,
}: {
  points: MapPoint[];
  onOpen: (id: string) => void;
  label: string;
}) {
  // Equirectangular-ish frame
  const project = (lon: number, lat: number) => {
    const x = ((lon + 180) / 360) * 1000;
    const y = ((90 - lat) / 180) * 500;
    return { x, y };
  };

  const palestinePaths = PALESTINE_POLYGONS.features.flatMap((f) => {
    const rings = (f.geometry as GeoJSON.Polygon).coordinates;
    return rings.map((ring) =>
      ring
        .map(([lon, lat], i) => {
          const { x, y } = project(lon, lat);
          return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ") + " Z"
    );
  });

  return (
    <div className="relative h-full w-full overflow-hidden rounded-[22px] border border-border bg-[color:var(--brand-tint,#e3f2ff)]">
      <svg
        viewBox="0 0 1000 500"
        role="img"
        aria-label={label}
        className="h-full w-full"
      >
        <rect width="1000" height="500" fill="transparent" />
        {palestinePaths.map((d, i) => (
          <path
            key={`ps-${i}`}
            d={d}
            fill="var(--brass, #c9a227)"
            fillOpacity={0.35}
            stroke="var(--brass, #c9a227)"
            strokeWidth={1.5}
          />
        ))}
        {/* Country names stand in for the outlines this drawing doesn't have. */}
        {COUNTRY_LABELS.map((c) => {
          const { x, y } = project(c.anchor[0], c.anchor[1]);
          const ours = c.code === "PS";
          return (
            <text
              key={c.code}
              x={ours ? x - 11 : x}
              y={ours ? y + 4 : y - 10}
              textAnchor={ours ? "end" : "middle"}
              className={ours ? "fill-[color:var(--ink,#1a1d26)] text-[13px] font-semibold" : "fill-[color:var(--ink-3,#5b6272)] text-[8px]"}
            >
              {c.name}
            </text>
          );
        })}
        {points.map((p) => {
          const { x, y } = project(p.lon, p.lat);
          return (
            <g key={p.id} className="cursor-pointer" onClick={() => onOpen(p.id)}>
              <circle cx={x} cy={y} r={6} fill={p.color || "var(--brand, #1f6fd4)"} stroke="#fff" strokeWidth={2} />
              <title>{p.label}</title>
            </g>
          );
        })}
      </svg>
      <p className="absolute bottom-2 left-3 text-[11px] text-muted-foreground">
        A simple map, because the full one didn&apos;t load. Tap a pin, or use the list.
      </p>
    </div>
  );
}
