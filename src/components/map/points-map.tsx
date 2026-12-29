"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { GeoJSONSource, Map as MlMap, MapLayerMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { RotateCcw } from "lucide-react";
import {
  createMap,
  isDark,
  prefersReducedMotion,
  REMOTE_DARK_STYLE_URL,
  REMOTE_STYLE_URL,
  resolveColor,
  styleFor,
  WORLD,
} from "./base-map";
import { COUNTRY_LABELS, PALESTINE_POLYGONS } from "@/lib/geo/countries";

export type MapPoint = {
  id: string;
  lat: number;
  lon: number;
  color: string;
  quiet?: boolean;
  approximate?: boolean;
  /** Never folded into a numbered group with its neighbours. Palestine always stands on its own. */
  keep?: boolean;
  label: string;
};

/**
 * Interactive SC points map. Clusters on zoom-out, opens records on click.
 * Always draws curated Palestine polygons + label on top of the basemap.
 */
export function PointsMap({
  points,
  onOpen,
  card,
  onFail,
  label,
  className,
}: {
  points: MapPoint[];
  onOpen: (id: string) => void;
  card: (ids: string[]) => ReactNode;
  onFail: () => void;
  label: string;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const pointsRef = useRef(points);
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<{ ids: string[]; x: number; y: number; w: number } | null>(
    null
  );
  const openRef = useRef(onOpen);
  const failRef = useRef(onFail);

  useEffect(() => {
    openRef.current = onOpen;
    failRef.current = onFail;
  });

  const data = (list: MapPoint[]) => ({
    type: "FeatureCollection" as const,
    features: list.map((p) => ({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
      properties: {
        id: p.id,
        color: resolveColor(p.color),
        quiet: Boolean(p.quiet),
        approximate: Boolean(p.approximate),
      },
    })),
  });

  const fitAll = (map: MlMap, list: MapPoint[], animate: boolean) => {
    if (!list.length) {
      return map.fitBounds(WORLD, { padding: 24, duration: 0 });
    }
    const lons = list.map((p) => p.lon);
    const lats = list.map((p) => p.lat);
    const span: [[number, number], [number, number]] = [
      [Math.min(...lons), Math.min(...lats)],
      [Math.max(...lons), Math.max(...lats)],
    ];
    map.fitBounds(span, {
      padding: 48,
      maxZoom: 5,
      duration: animate && !prefersReducedMotion() ? 600 : 0,
    });
  };

  useEffect(() => {
    let cancelled = false;
    let observer: MutationObserver | undefined;
    (async () => {
      const made = box.current
        ? await createMap(box.current, { bounds: WORLD }).catch(() => null)
        : null;
      if (cancelled) return made?.map.remove();
      if (!made) return failRef.current();
      const { map, bm, usedTiles } = made;
      mapRef.current = map;

      const overlay = () => {
        const surface = resolveColor("var(--surface, #ffffff)");
        const ink = resolveColor("var(--ink, #1a1d26)");
        const brand = resolveColor("var(--brand, #1f6fd4)");
        const brass = resolveColor("var(--brass, #c9a227)");

        if (map.getSource("palestine")) {
          // style reload — remove old layers first
          for (const id of [
            "palestine-fill",
            "palestine-line",
            "country-labels",
            "approx",
            "marks",
            "clusters",
            "counts",
            "kept-approx",
            "kept-marks",
            "palestine-label",
          ]) {
            if (map.getLayer(id)) map.removeLayer(id);
          }
          for (const id of ["palestine", "country-labels", "points", "kept", "palestine-label"]) {
            if (map.getSource(id)) map.removeSource(id);
          }
        }

        map.addSource("palestine", { type: "geojson", data: PALESTINE_POLYGONS });
        map.addLayer({
          id: "palestine-fill",
          type: "fill",
          source: "palestine",
          paint: { "fill-color": brass, "fill-opacity": 0.28 },
        });
        map.addLayer({
          id: "palestine-line",
          type: "line",
          source: "palestine",
          paint: { "line-color": brass, "line-width": 1.5 },
        });

        map.addSource("country-labels", {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            features: COUNTRY_LABELS.filter((c) => c.code !== "PS").map((c) => ({
              type: "Feature",
              geometry: { type: "Point", coordinates: c.anchor },
              properties: { name: c.name, code: c.code },
            })),
          },
        });
        map.addLayer({
          id: "country-labels",
          type: "symbol",
          source: "country-labels",
          layout: {
            "text-field": ["get", "name"],
            "text-size": 11,
            "text-font": ["Noto Sans Regular"],
            "text-allow-overlap": false,
          },
          paint: {
            "text-color": ink,
            "text-halo-color": surface,
            "text-halo-width": 1.5,
          },
        });

        map.addSource("points", {
          type: "geojson",
          data: data(pointsRef.current.filter((p) => !p.keep)),
          cluster: true,
          clusterRadius: 34,
          clusterMaxZoom: 5,
        });
        map.addLayer({
          id: "approx",
          type: "circle",
          source: "points",
          filter: ["all", ["!", ["has", "point_count"]], ["get", "approximate"]],
          paint: {
            "circle-radius": 16,
            "circle-color": ["get", "color"],
            "circle-opacity": 0.14,
            "circle-stroke-width": 1,
            "circle-stroke-color": ["get", "color"],
            "circle-stroke-opacity": 0.4,
          },
        });
        map.addLayer({
          id: "marks",
          type: "circle",
          source: "points",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-radius": ["case", ["get", "quiet"], 4.5, 6.5],
            "circle-color": ["get", "color"],
            "circle-opacity": ["case", ["get", "quiet"], 0.6, 1],
            "circle-stroke-width": 2,
            "circle-stroke-color": surface,
          },
        });
        map.addLayer({
          id: "clusters",
          type: "circle",
          source: "points",
          filter: ["has", "point_count"],
          paint: {
            "circle-radius": ["step", ["get", "point_count"], 14, 10, 18, 40, 22],
            "circle-color": surface,
            "circle-stroke-width": 3,
            "circle-stroke-color": brand,
          },
        });
        map.addLayer({
          id: "counts",
          type: "symbol",
          source: "points",
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-size": 12,
            "text-font": ["Noto Sans Regular"],
            "text-allow-overlap": true,
          },
          paint: { "text-color": ink },
        });

        // Last, so nothing is ever drawn over it.
        map.addSource("kept", { type: "geojson", data: data(pointsRef.current.filter((p) => p.keep)) });
        map.addLayer({
          id: "kept-approx",
          type: "circle",
          source: "kept",
          filter: ["get", "approximate"],
          paint: { "circle-radius": 14, "circle-color": ["get", "color"], "circle-opacity": 0.18 },
        });
        map.addLayer({
          id: "kept-marks",
          type: "circle",
          source: "kept",
          paint: { "circle-radius": 6.5, "circle-color": ["get", "color"], "circle-stroke-width": 2, "circle-stroke-color": surface },
        });
        const palestine = COUNTRY_LABELS.find((c) => c.code === "PS")!;
        map.addLayer({
          id: "palestine-label",
          type: "symbol",
          source: { type: "geojson", data: { type: "Feature", geometry: { type: "Point", coordinates: palestine.anchor }, properties: {} } },
          layout: {
            "text-field": palestine.name,
            "text-size": 14,
            "text-font": ["Noto Sans Regular"],
            // Over the sea, so it never covers a neighbouring committee.
            "text-anchor": "right",
            "text-offset": [-1, 0],
            "text-allow-overlap": true,
            "text-ignore-placement": true,
          },
          paint: { "text-color": ink, "text-halo-color": surface, "text-halo-width": 2 },
        });

        void usedTiles;
      };

      // On a slow line the map may never finish; show the drawn map instead of a grey box.
      const slow = window.setTimeout(() => {
        if (!cancelled) failRef.current();
      }, 15_000);
      map.on("load", () => {
        window.clearTimeout(slow);
        overlay();
        fitAll(map, pointsRef.current, false);
        map.resize();
        setReady(true);
      });

      const show = (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        map.getCanvas().style.cursor = "pointer";
        const at = { x: e.point.x, y: e.point.y, w: map.getContainer().clientWidth };
        if (f.properties?.cluster_id !== undefined) {
          const src = map.getSource("points") as GeoJSONSource;
          void src
            .getClusterLeaves(f.properties.cluster_id as number, 50, 0)
            .then((leaves) =>
              setHover({ ids: leaves.map((l) => String(l.properties?.id)), ...at })
            );
        } else setHover({ ids: [String(f.properties?.id)], ...at });
      };
      const hide = () => {
        map.getCanvas().style.cursor = "";
        setHover(null);
      };
      for (const layer of ["marks", "kept-marks", "clusters"]) {
        map.on("mousemove", layer, show);
        map.on("mouseleave", layer, hide);
      }
      for (const layer of ["marks", "kept-marks"])
        map.on("click", layer, (e) => {
          const id = e.features?.[0]?.properties?.id;
          if (id) openRef.current(String(id));
        });
      map.on("click", "clusters", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const src = map.getSource("points") as GeoJSONSource;
        void src.getClusterExpansionZoom(f.properties?.cluster_id as number).then((zoom) => {
          setHover(null);
          map.easeTo({
            center: ((f.geometry as unknown as { coordinates: [number, number] }).coordinates),
            zoom,
            duration: prefersReducedMotion() ? 0 : 500,
          });
        });
      });
      map.on("movestart", () => setHover(null));

      let dark = isDark();
      observer = new MutationObserver(() => {
        if (isDark() === dark) return;
        dark = isDark();
        map.setStyle(usedTiles ? styleFor(bm, dark) : dark ? REMOTE_DARK_STYLE_URL : REMOTE_STYLE_URL);
        map.once("style.load", overlay);
      });
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      });
    })();
    return () => {
      cancelled = true;
      observer?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    pointsRef.current = points;
    const src = mapRef.current?.getSource("points") as GeoJSONSource | undefined;
    src?.setData(data(points.filter((p) => !p.keep)));
    (mapRef.current?.getSource("kept") as GeoJSONSource | undefined)?.setData(data(points.filter((p) => p.keep)));
  }, [points]);

  return (
    <div className={`relative h-full w-full ${className ?? ""}`}>
      {/* Inline: the map library's stylesheet sets position: relative, which would collapse this to nothing. */}
      <div ref={box} role="region" aria-label={label} style={{ position: "absolute", inset: 0 }} />
      {!ready ? <div className="skeleton absolute inset-0 animate-pulse bg-muted" aria-hidden /> : null}
      {hover ? (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 w-56 -translate-x-1/2 -translate-y-[calc(100%+14px)] rounded-[12px] border border-border bg-card p-3 text-xs shadow-lg"
          style={{
            left: Math.min(Math.max(hover.x, 124), Math.max(124, hover.w - 124)),
            top: Math.max(hover.y, 150),
          }}
        >
          {card(hover.ids)}
        </div>
      ) : null}
      {ready ? (
        <button
          type="button"
          aria-label="Show every committee"
          title="Show every committee"
          onClick={() => mapRef.current && fitAll(mapRef.current, pointsRef.current, true)}
          className="absolute top-[5.4rem] right-[10px] z-10 grid size-[29px] place-items-center rounded-[4px] bg-card text-muted-foreground shadow-[0_0_0_2px_rgba(0,0,0,0.1)] hover:text-foreground"
        >
          <RotateCcw className="size-3.5" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
