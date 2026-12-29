import type { LngLatBoundsLike, Map as MlMap, StyleSpecification } from "maplibre-gl";

/**
 * Self-hosted MapLibre basemap for SCOS.
 * Prefer PMTiles when present; callers fall back to the SVG world map.
 * Country names for critical places (Palestine) come from our curated layer,
 * not from whatever a third-party tile set happens to print.
 */

export const MAP_TILES_URL = "/map/tiles.pmtiles";
/** Used when the self-hosted archive is not deployed. Palestine is still drawn by us. */
export const REMOTE_STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
export const REMOTE_DARK_STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
export const WORLD: [[number, number], [number, number]] = [
  [-170, -55],
  [190, 75],
];
export const MAX_ZOOM = 8;

const absolute = (url: string) => new URL(url, window.location.origin).toString();

let protocolAdded = false;

export async function loadMapLibre() {
  const [ml, pm, bm] = await Promise.all([
    import("maplibre-gl"),
    import("pmtiles"),
    import("@protomaps/basemaps"),
  ]);
  if (!protocolAdded) {
    ml.setWorkerUrl(absolute("/vendor/maplibre-gl-worker.mjs"));
    ml.addProtocol("pmtiles", new pm.Protocol().tile);
    protocolAdded = true;
  }
  return { ml, bm };
}

export function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Off until the archive is uploaded and NEXT_PUBLIC_MAP_TILES=1 is set: asking for a missing file logs an error on every visit. */
export async function tilesAvailable() {
  if (process.env.NEXT_PUBLIC_MAP_TILES !== "1") return false;
  try {
    const r = await fetch(absolute(MAP_TILES_URL), { headers: { range: "bytes=0-6" } });
    if (!r.ok) return false;
    const head = new Uint8Array(await r.arrayBuffer()).slice(0, 7);
    return String.fromCharCode(...head) === "PMTiles";
  } catch {
    return false;
  }
}

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The workspace's own switch decides, not the device: light is the default. */
export const isDark = () => document.documentElement.classList.contains("dark");

type Basemaps = Awaited<ReturnType<typeof loadMapLibre>>["bm"];

export function styleFor(bm: Basemaps, dark: boolean): StyleSpecification {
  const origin = window.location.origin;
  return {
    version: 8,
    glyphs: `${origin}/map/fonts/{fontstack}/{range}.pbf`,
    sprite: `${origin}/map/sprites/${dark ? "dark" : "white"}`,
    sources: {
      protomaps: {
        type: "vector",
        url: `pmtiles://${absolute(MAP_TILES_URL)}`,
        attribution:
          '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a> · <a href="https://protomaps.com" target="_blank" rel="noreferrer">Protomaps</a>',
      },
    },
    layers: bm.layers("protomaps", bm.namedFlavor(dark ? "dark" : "white"), { lang: "en" }),
  };
}

/** Quiet solid style used when PMTiles are not deployed yet. */
export function solidStyle(dark: boolean): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [
      {
        id: "background",
        type: "background",
        paint: {
          "background-color": dark ? "#1a1d26" : "#e8eef6",
        },
      },
    ],
  };
}

export async function createMap(
  container: HTMLElement,
  opts: { bounds?: LngLatBoundsLike; center?: [number, number]; zoom?: number } = {}
): Promise<{
  map: MlMap;
  ml: Awaited<ReturnType<typeof loadMapLibre>>["ml"];
  bm: Basemaps;
  usedTiles: boolean;
} | null> {
  if (!webglAvailable()) return null;
  const { ml, bm } = await loadMapLibre();
  const usedTiles = await tilesAvailable();
  const map = new ml.Map({
    container,
    style: usedTiles ? styleFor(bm, isDark()) : isDark() ? REMOTE_DARK_STYLE_URL : REMOTE_STYLE_URL,
    ...(opts.center
      ? { center: opts.center, zoom: opts.zoom ?? 2 }
      : { bounds: opts.bounds ?? WORLD, fitBoundsOptions: { padding: 24 } }),
    minZoom: 1,
    maxZoom: MAX_ZOOM,
    cooperativeGestures: true,
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
    fadeDuration: prefersReducedMotion() ? 0 : 300,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
  return { map, ml, bm, usedTiles };
}

export function resolveColor(css: string, el: HTMLElement = document.body): string {
  const probe = document.createElement("span");
  probe.style.color = css;
  el.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  const c = document.createElement("canvas").getContext("2d");
  if (!c) return computed;
  c.fillStyle = computed;
  c.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = c.getImageData(0, 0, 1, 1).data;
  return `rgba(${r}, ${g}, ${b}, ${(a ?? 255) / 255})`;
}
