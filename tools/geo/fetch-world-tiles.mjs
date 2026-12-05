#!/usr/bin/env node
/**
 * Downloads a low-zoom world PMTiles archive into public/map/tiles.pmtiles.
 * Overwrite freely — the Palestine overlay is drawn from our curated GeoJSON, not this file.
 */
import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, "../../public/map");
const outFile = path.join(outDir, "tiles.pmtiles");

// Public demo extract (Protomaps). Replace with a self-hosted mirror in production.
const SOURCE =
  process.env.SCOS_PMTILES_URL ||
  "https://build.protomaps.com/20240313.pmtiles";

async function main() {
  await mkdir(outDir, { recursive: true });
  console.log(`Fetching ${SOURCE}`);
  console.log(`→ ${outFile}`);
  console.log("This can be large. Prefer a low-zoom extract for deploy.");

  const res = await fetch(SOURCE);
  if (!res.ok || !res.body) {
    throw new Error(`Download failed: ${res.status} ${res.statusText}`);
  }

  await pipeline(Readable.fromWeb(res.body), createWriteStream(outFile));
  console.log("Done. SVG fallback remains available if WebGL or tiles fail.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
